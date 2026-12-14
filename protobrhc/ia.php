<?php
/* Version C 3.1 — 12/12/2026 · gain fiscal du diagnostic et du Label RH expliqué en détail (actions « explique » et « julia ») quand le portail transmet gain_fiscal_explication ; C 2.7 : Julia : 1 à 200 salariés, formule Amundi et offres packagées CAA selon l'effectif ; prévoyance de la convention et conventions citées (2.6) ; santé (2.4) ; action « julia » (2.0) · historique : VERSIONS.md */
/* ============================================================
   MOTEUR IA DU PARCOURS — version C du test A/B (protobrhc)
   ------------------------------------------------------------
   Version C = socle protobrh/ (version Standard) + couche IA.
   Même principe que chatbot.php : le navigateur n'appelle que ce
   fichier, la clé Mistral reste dans config.php côté serveur.

   Actions (paramètre « action ») :
     inspire   : idées de priorités RH à partir des entreprises similaires
     explique  : explication en langage simple d'une estimation
                 (les montants viennent du moteur de calcul, l'IA ne calcule pas)
     preconise : 2 à 3 pistes justifiées et séquencées (grille d'orientation)
     synthese  : synthèse du lead pour l'expert BRH / le conseiller pro
                 (argumentaire de vente, jamais affiché au dirigeant)
     julia     : réponse de Julia, l'assistante RH présente sur chaque page,
                 à une question libre (page, contexte calculé par le moteur,
                 deux derniers échanges) ; au plus 2 liens choisis dans la
                 liste des pages fournie par le navigateur

   Réponse : {"ok":true,"data":{...},"source":"mistral"}
             ou {"ok":false,"debug":"..."} → la page affiche alors
             sa version de démonstration (règles locales, sans IA).
   ============================================================ */

declare(strict_types=1);
require_once __DIR__ . '/acces.php';
brh_acces_api();                                    // réservé aux personnes connectées (porte d'accès)
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

/* -------- enveloppe encodée (base64), comme chatbot.php : évite les faux positifs du pare-feu (WAF) -------- */
$RAW = (string) file_get_contents('php://input');
$ENC = trim($RAW) !== '' && substr(ltrim($RAW), 0, 1) !== '{';
ob_start(static function (string $buf) use ($ENC): string {
  if (!$ENC) return $buf;
  return (string) json_encode(['e' => 1, 'b' => base64_encode($buf)]);
});

ini_set('display_errors', '0');
@set_time_limit(60);
register_shutdown_function(static function () {
  $e = error_get_last();
  if ($e && in_array($e['type'], [E_ERROR, E_PARSE, E_CORE_ERROR, E_COMPILE_ERROR], true)) {
    while (ob_get_level() > 0) ob_end_clean();
    if (!headers_sent()) header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['ok' => false, 'debug' => 'Erreur PHP : ' . $e['message'] . ' (ligne ' . $e['line'] . ')'], JSON_UNESCAPED_UNICODE);
  }
});

function ia_fail(string $dbg): void { echo json_encode(['ok' => false, 'debug' => $dbg], JSON_UNESCAPED_UNICODE); exit; }

/* -------- clé et modèle (config.php, lecture tolérante comme chatbot.php) -------- */
$KEY = ''; $MODEL = 'mistral-small-latest';
$cfg = __DIR__ . '/config.php';
if (is_file($cfg)) {
  ob_start(); try { require_once $cfg; } catch (\Throwable $e) {} ob_end_clean();
  if (defined('MISTRAL_API_KEY')) $KEY = trim((string) constant('MISTRAL_API_KEY'));
  if (defined('MISTRAL_MODEL'))   $MODEL = trim((string) constant('MISTRAL_MODEL'));
  if ($KEY === '') {
    $txt = (string) @file_get_contents($cfg);
    if (preg_match('/MISTRAL_API_KEY[^=]*=\s*[\'"\x{2018}\x{2019}\x{201C}\x{201D}]\s*([A-Za-z0-9_\-]{10,})\s*[\'"\x{2018}\x{2019}\x{201C}\x{201D}]/u', $txt, $m)) $KEY = $m[1];
  }
}
if ($KEY === '' || stripos($KEY, 'REMPLACER') !== false || stripos($KEY, 'votre') !== false) ia_fail('Clé Mistral absente de config.php');

/* -------- limite anti-abus par IP / heure (partagée entre les actions) -------- */
const IA_RATE_PER_HOUR = 80;
$ip = $_SERVER['REMOTE_ADDR'] ?? 'x';
$rl = sys_get_temp_dir() . '/brh_ia_rl_' . md5($ip);
$now = time(); $hits = [];
if (is_readable($rl)) $hits = array_filter((array) json_decode((string) file_get_contents($rl), true), static fn($t) => (int) $t > $now - 3600);
if (count($hits) >= IA_RATE_PER_HOUR) { http_response_code(429); ia_fail('Trop de requêtes, réessayez dans quelques minutes'); }
$hits[] = $now; @file_put_contents($rl, json_encode(array_values($hits)));

/* -------- lecture de la requête -------- */
$in = [];
if ($ENC) { $d = base64_decode(trim($RAW), true); if ($d !== false) $in = json_decode($d, true) ?: []; }
else      { $in = json_decode($RAW, true) ?: []; }
$action = (string) ($in['action'] ?? '');
$ctx    = is_array($in['ctx'] ?? null) ? $in['ctx'] : [];
if (!in_array($action, ['inspire', 'explique', 'preconise', 'synthese', 'julia'], true)) ia_fail('Action inconnue');
if (strlen((string) json_encode($ctx)) > 12000) ia_fail('Contexte trop volumineux');

/* -------- nettoyage : liste blanche, aucune donnée personnelle (nom, e-mail, téléphone) -------- */
function ia_clean($v, int $depth = 0) {
  if ($depth > 6) return null;   // 6 : détail par solution du devis transmis à Julia (contexte → estimation → detail → solution)
  if (is_array($v)) {
    $o = [];
    foreach (array_slice($v, 0, 30, true) as $k => $x) {
      if (is_string($k) && preg_match('/(nom|prenom|email|mail|tel|phone|telephone|adresse|siret|siren|raison_sociale)$/i', $k)) continue;
      $c = ia_clean($x, $depth + 1);
      if ($c !== null && $c !== '' && $c !== []) $o[$k] = $c;
    }
    return $o;
  }
  if (is_bool($v) || is_int($v) || is_float($v)) return $v;
  if (is_string($v)) {
    $s = trim(mb_substr($v, 0, 300));
    $s = preg_replace('/[\w.+-]+@[\w-]+\.[\w.]+/u', '[e-mail retiré]', $s);
    $s = preg_replace('/(?:\+33|0)\s?[1-9](?:[\s.-]?\d{2}){4}/', '[téléphone retiré]', $s);
    return $s;
  }
  return null;
}
$ctx = ia_clean($ctx) ?: [];
$ctxJson = json_encode($ctx, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);

$knowledge   = is_readable(__DIR__ . '/connaissances.txt') ? trim((string) file_get_contents(__DIR__ . '/connaissances.txt')) : '';
$orientation = is_readable(__DIR__ . '/orientation.txt')   ? trim((string) file_get_contents(__DIR__ . '/orientation.txt'))   : '';
$version     = is_readable(__DIR__ . '/connaissances-version.txt') ? trim((string) file_get_contents(__DIR__ . '/connaissances-version.txt')) : '';
/* version C : devis et souscription de 1 à 200 salariés pour l'ensemble des offres, au-delà l'expert BRH (le diagnostic
   reste possible) ; formule Amundi et offres packagées CAA selon l'effectif (décisions du 16/11/2026). Les textes du socle
   (base documentaire, grille d'orientation) parlent encore d'un devis en ligne de 5 à 50 salariés et d'une offre santé CAA
   pour les moins de 50 salariés : ils sont ajustés ici, sans modifier le socle */
function ia_portee_c(string $t): string {
  $t = str_replace(['devis en ligne (5 à 50 salariés)', 'devis en ligne (5 à 50 salariés)'], 'devis en ligne (1 à 200 salariés)', $t);
  $t = preg_replace('/^- 5 à 50 salariés :/mu', '- 1 à 50 salariés :', $t);
  $t = preg_replace('/^- Plus de 50 salariés : (.*?)prochaine étape proposée = [^\n]*$/mu',
    '- 51 à 200 salariés : $1prochaine étape proposée = devis en ligne sur le portail (forfait social inclus) puis échange avec un expert BRH de la Caisse régionale.' . "\n" . '- Au-delà de 200 salariés : prise de contact avec un expert BRH de la Caisse régionale (offre sur mesure) ; le diagnostic et la simulation restent possibles sur le portail.', $t);
  /* offre santé et prévoyance packagée de Crédit Agricole Assurances : jusqu'à 200 salariés (au lieu de « moins de 50 ») */
  $t = str_replace('OFFRE SANTÉ COLLECTIVE CRÉDIT AGRICOLE ASSURANCES (MOINS DE 50 SALARIÉS)', 'OFFRES SANTÉ ET PRÉVOYANCE PACKAGÉES CRÉDIT AGRICOLE ASSURANCES (JUSQU\'À 200 SALARIÉS)', $t);
  $t = preg_replace('/Pour les entrepreneurs et les entreprises de moins de 50 salariés,/u', 'Pour les entrepreneurs et les entreprises jusqu\'à 200 salariés (offres packagées santé et prévoyance),', $t);
  $t = preg_replace('/À partir de 50 salariés, l\'expert BRH de la Caisse régionale construit une\s+offre sur mesure\./u', 'Au-delà de 200 salariés, les experts de Crédit Agricole Assurances construisent avec l\'expert BRH de la Caisse régionale une offre sur mesure.', $t);
  /* formule Amundi conseillée selon l'effectif */
  $t = str_replace("6. FORMULES AMUNDI (épargne salariale et retraite)\n", "6. FORMULES AMUNDI (épargne salariale et retraite)\n- Formule conseillée selon l'effectif, prioritaire sur les règles suivantes : 1 à 10 salariés = formule Convergence (PEI + PER COL-I) ; 11 à 49 salariés = formules Découverte et Intégrale ; 50 à 200 salariés = formule Intégrale ; au-delà de 200 salariés = expert BRH.\n", $t);
  return (string) $t;
}
$knowledge = ia_portee_c($knowledge); $orientation = ia_portee_c($orientation);
$temperature = 0.2;

/* -------- consignes communes -------- */
$base = "Tu es l'IA du Portail Banque des Ressources Humaines (BRH) du Crédit Agricole, qui accompagne des chefs d'entreprise "
      . "(pros, TPE, PME) dans leur parcours. Tu réponds en français, de façon claire, chaleureuse et concrète, sans jargon. "
      . "Règles absolues : (1) n'invente jamais de chiffre, de plafond, de tarif ni de garantie ; (2) n'effectue aucun calcul : "
      . "les montants fournis viennent du moteur de calcul du portail et tu peux seulement les citer et les expliquer ; "
      . "(3) les règles et dispositifs viennent uniquement de la base documentaire ; (4) ce que tu produis est une orientation "
      . "indicative, l'expert BRH de la Caisse régionale conseille et engage ; (5) ne révèle jamais si l'entreprise est cliente "
      . "du Crédit Agricole ; (6) tu réponds UNIQUEMENT par un objet JSON valide, au format demandé, sans texte autour.";

/* C 3.1 : gain fiscal du diagnostic, souvent mal compris. Le portail transmet sa définition, un exemple chiffré
   (augmentation de salaire au même net : coût, charges patronales, charges salariales, impôt), les hypothèses et le détail
   par dispositif (gain_fiscal_explication, detail_simulation) : l'IA les explique sans calculer d'autres montants. */
$gf = strpos($ctxJson, '"gain_fiscal_explication"') !== false;
$consGf = "GAIN FISCAL : les DONNÉES contiennent gain_fiscal_explication (et detail_simulation) ; ce montant est souvent mal compris, explique-le en détail. "
        . "1) Donne sa définition (definition) : ce qu'une augmentation de salaire apportant le même net coûterait en plus à l'entreprise, pour tous les salariés. "
        . "2) Déroule l'exemple chiffré (exemple) : augmentation nette par salarié et pour tous, coût de cette augmentation pour l'entreprise, dont charges patronales, "
        . "puis charges salariales et impôt sur le revenu, coût des dispositifs, gain fiscal. 3) Explique pourquoi (pourquoi, hypotheses). "
        . "4) Pour chaque dispositif de detail_simulation, cite son coût par salarié, son net, l'augmentation au même net et son gain, avec ses prélèvements. "
        . "Sur le Label RH (simulation_du_portail), la simulation porte seulement sur les offres que l'entreprise ne propose pas encore (offres_simulees) : dis-le, et ne présente pas les offres déjà en place comme un gain. "
        . "Cite les montants tels quels, sans en calculer d'autres ; rappelle que ce sont des valeurs standard, à affiner dans le devis et à confirmer avec l'expert. ";

switch ($action) {
  case 'inspire':
    $task = "TÂCHE : le dirigeant ne sait pas comment noter ses priorités RH. Inspire-le à partir du BENCHMARK fourni "
          . "(priorités moyennes d'entreprises similaires : même secteur, même taille, même région ; données agrégées et anonymisées). "
          . "N'utilise que les données du benchmark, sans en inventer d'autres. "
          . "Format : {\"intro\":\"1 à 2 phrases qui disent ce que priorisent les entreprises similaires\","
          . "\"idees\":[{\"axe\":\"protection|partageValeur|pouvoirAchat|retraite\",\"titre\":\"idée courte\",\"pourquoi\":\"1 phrase concrète pour CETTE entreprise\"}] (3 idées, de la plus à la moins prioritaire),"
          . "\"question\":\"une question simple pour l'aider à se décider\"}";
    $max = 450; $useKb = false; break;
  case 'explique':
    $task = "TÂCHE : explique au dirigeant, en langage simple, l'estimation fournie (RESULTATS). Si un SCENARIO « et si » est fourni, "
          . "explique la différence entre « avant » et « après » en citant les deux montants fournis. Si une QUESTION est posée, réponds-y "
          . "en t'appuyant sur la base documentaire ; si la réponse n'y est pas, propose l'expert. "
          . ($gf ? $consGf . "Dans ce cas, l'explication fait 120 à 220 mots (paragraphes séparés par \\n) et les points sont 3 à 5, un par dispositif si possible ; ces longueurs remplacent celles du format ci-dessous. " : '')
          . "Format : {\"explication\":\"60 à 110 mots\",\"points\":[\"3 points clés courts\"],\"vigilance\":\"1 point de vigilance tiré de la base documentaire, ou chaîne vide\"}";
    $max = $gf ? 1000 : 550; $useKb = true; break;
  case 'preconise':
    $task = "TÂCHE : à partir du PROFIL, propose 2 à 3 pistes prioritaires en appliquant la GRILLE D'ORIENTATION, puis séquence-les dans le temps. "
          . "Ne repropose pas ce qui est déjà en place : propose de le compléter. De 1 à 200 salariés, la prochaine étape peut être le devis en ligne ; "
          . "au-delà de 200 salariés, la prise de contact avec un expert BRH. "
          . "Format : {\"constat\":\"1 phrase qui résume le profil et l'enjeu\","
          . "\"pistes\":[{\"titre\":\"dispositif\",\"solution\":\"epargne|sante|retraite|avantages\",\"pourquoi\":\"1 à 2 phrases reliées au profil\",\"quand\":\"Maintenant|Ensuite|À l'échéance\",\"canal\":\"Devis en ligne|Avec un expert\"}],"
          . "\"prochaine_etape\":\"1 phrase\"}";
    $max = 700; $useKb = true; break;
  case 'julia':
    $task = "TÂCHE : tu es Julia, l'assistante RH du portail. Le dirigeant te pose une QUESTION depuis la PAGE indiquée. "
          . "Réponds-lui directement, comme une conseillère RH bienveillante : d'abord la réponse utile, puis l'étape suivante. "
          . "Tu peux t'appuyer sur la base documentaire, sur le CONTEXTE (montants calculés par le moteur du portail, à citer tels quels) "
          . "et sur les deux derniers échanges (HISTORIQUE). Tu peux donner des ordres de grandeur ou des règles générales présents dans la base "
          . "documentaire, en précisant qu'ils sont indicatifs ; si la réponse dépend de la situation de l'entreprise ou n'est pas dans la base, "
          . "dis-le simplement et propose l'expert BRH. Si la question sort du champ RH, avantages salariés, épargne salariale, santé, prévoyance, "
          . "retraite ou du portail, recentre poliment. Ne parle jamais de niveau de lead, de score ni de prospect. "
          . "De 1 à 200 salariés, le portail va jusqu'au devis et à la souscription pour toutes les offres ; au-delà de 200 salariés, recommande de prendre contact avec un expert BRH (le diagnostic et la simulation restent possibles). "
          . "FORMULE AMUNDI selon l'effectif : 1 à 10 salariés = Convergence (PEI + PER COL-I) ; 11 à 49 = Découverte et Intégrale ; 50 à 200 = Intégrale. "
          . "CRÉDIT AGRICOLE ASSURANCES : offres packagées santé et prévoyance jusqu'à 200 salariés ; au-delà, les experts CAA construisent l'offre sur mesure. "
          . "CONVENTION SANTÉ : si CONTEXTE.convention_sante est au statut « confirmé », tu peux citer ses exigences (régime de branche, part employeur, "
          . "ayants droit, points à vérifier) en précisant qu'il s'agit d'un document de travail que l'expert confirme ; si elle est « à vérifier », "
          . "n'en décris pas le contenu : rappelle le socle légal et dis que l'expert vérifie la convention. "
          . "CONVENTION PRÉVOYANCE : même règle pour CONTEXTE.convention_prevoyance (régime de branche, population couverte, exigences, part employeur, "
          . "capital décès) ; rappelle que la loi n'impose la prévoyance qu'aux cadres (1,50 % de la tranche A à la charge de l'employeur) et que le reste vient de la branche. "
          . "CONVENTIONS CITÉES : si CONTEXTE.conventions_citees est présent, réponds pour ces conventions avec la même règle (détails seulement si « confirmé »). "
          . ($gf ? $consGf . "Si la question porte sur le gain fiscal ou l'estimation, ta réponse peut aller jusqu'à 220 mots. " : '')
          . "LIENS : choisis 0, 1 ou 2 identifiants dans LIENS_POSSIBLES, les plus utiles pour la suite, jamais la page en cours. "
          . "Format : {\"reponse\":\"60 à 150 mots, paragraphes courts séparés par \\n, **gras** autorisé\",\"points\":[\"0 à 3 points clés courts\"],"
          . "\"liens\":[\"identifiant\"],\"chiffres\":true|false (true si ta réponse cite un montant ou un taux)}";
    $max = $gf ? 900 : 600; $useKb = true; $temperature = 0.4; break;
  default: /* synthese */
    $task = "TÂCHE : rédige pour l'expert BRH (ou le conseiller pro) de la Caisse régionale la synthèse du lead fourni, pour qu'il le reprenne "
          . "sans rien redemander au dirigeant. Pas de donnée personnelle. "
          . "Si CONTEXTE.convention_sante ou CONTEXTE.convention_prevoyance sont fournis, intègre leurs exigences et leur statut (« confirmé » ou « à vérifier »). "
          . "Format : {\"titre\":\"1 ligne : type d'entreprise, taille, enjeu\",\"synthese\":[\"5 lignes courtes : profil, besoins prioritaires, gains estimés (cités), panier, existant et échéances\"],"
          . "\"questions\":[\"3 questions à poser lors du rappel\"],\"pieces\":[\"2 à 3 pièces à demander\"],\"angle\":\"1 phrase : l'angle d'approche conseillé\"}";
    $max = 650; $useKb = true;
}

$system = $base . "\n\n" . $task
  . ($useKb && $knowledge !== '' ? "\n\n=== BASE DOCUMENTAIRE ===\n" . $knowledge : '')
  . ($action === 'preconise' && $orientation !== '' ? "\n\n=== GRILLE D'ORIENTATION ===\n" . $orientation : '')
  . ($action === 'julia' && $version !== '' ? "\n\n=== CE SITE (VERSION C) ===\n" . $version : '')
  . ($action === 'julia' && $orientation !== '' ? "\n\n=== GRILLE D'ORIENTATION ===\n" . $orientation : '')
  . "\n=== FIN ===";

$payload = json_encode([
  'model'           => $MODEL,
  'messages'        => [['role' => 'system', 'content' => $system], ['role' => 'user', 'content' => "DONNÉES :\n" . $ctxJson]],
  'max_tokens'      => $max,
  'temperature'     => $temperature,
  'response_format' => ['type' => 'json_object'],
], JSON_UNESCAPED_UNICODE);

$ch = curl_init('https://api.mistral.ai/v1/chat/completions');
curl_setopt_array($ch, [
  CURLOPT_RETURNTRANSFER => true, CURLOPT_POST => true, CURLOPT_POSTFIELDS => $payload,
  CURLOPT_HTTPHEADER => ['Content-Type: application/json', 'Authorization: Bearer ' . $KEY],
  CURLOPT_TIMEOUT => 45, CURLOPT_CONNECTTIMEOUT => 10,
]);
$resp = curl_exec($ch); $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE); $cerr = curl_error($ch); curl_close($ch);
if ($resp === false || $code >= 400) ia_fail($resp === false ? 'Appel Mistral impossible : ' . $cerr : 'Mistral HTTP ' . $code . ' : ' . mb_substr((string) $resp, 0, 200));

$j = json_decode((string) $resp, true);
$txt = (string) ($j['choices'][0]['message']['content'] ?? '');
$txt = preg_replace('/^```(?:json)?\s*|\s*```$/', '', trim($txt));
$data = json_decode($txt, true);
if (!is_array($data)) ia_fail('Réponse IA non exploitable');
/* Julia : liens limités à la liste fournie par la page, 2 au plus ; aucune mention interne */
if ($action === 'julia') {
  $permis = [];
  foreach ((array) ($ctx['liens_possibles'] ?? []) as $l) if (is_array($l) && isset($l['id'])) $permis[] = (string) $l['id'];
  $interne = static fn($t): string => (string) preg_replace('/\b(lead|prospect)s?\s+(ultra[- ]?)?(chaud|tiède|froid|abandonniste)s?\b/iu', 'demande', is_scalar($t) ? (string) $t : '');
  $data['liens'] = array_values(array_slice(array_filter(array_map(static fn($x) => is_scalar($x) ? (string) $x : '', (array) ($data['liens'] ?? [])), static fn($x) => in_array($x, $permis, true)), 0, 2));
  $data['reponse'] = $interne($data['reponse'] ?? '');
  $data['points'] = array_values(array_slice(array_filter(array_map($interne, is_array($data['points'] ?? null) ? $data['points'] : [])), 0, 3));
}
echo json_encode(['ok' => true, 'data' => $data, 'source' => 'mistral', 'model' => $MODEL], JSON_UNESCAPED_UNICODE);
