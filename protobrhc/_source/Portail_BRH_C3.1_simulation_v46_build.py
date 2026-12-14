#!/usr/bin/env python3
"""Version C 3.1 — simulation du diagnostic chiffrée avec les valeurs standard de la démo hors ligne V4.6 (12/12/2026, demande de David CHARRETIER).

Usage : python3 Portail_BRH_C3.1_simulation_v46_build.py <index C 3.0> <protobrhc/index.html>
Chaîne complète : v2 → v3_precautions_build.py → v4_parcours_build.py → v4.1_julia_B_build.py → C3.0_en_ligne_build.py → ce script.

Ajoute simulation_v46.js (à côté de ce script), injecté en dernier dans chaque page ; il n'agit que sur le diagnostic :
  - pavé « Estimation du gain fiscal annuel (par rapport à une augmentation de salaire du même montant) » ;
  - montants calculés avec le modèle et les valeurs standard de la V4.6 (santé, prévoyance, pouvoir d'achat,
    épargne salariale, retraite) au lieu des forfaits 600 € / 400 € ;
  - « Voir le détail par dispositif » : une ligne par offre, avec l'offre standard, coût, net, augmentation au même net, gain.
Rien d'autre ne change. PAGES, __BRH_MOD et SHIM restent identiques octet pour octet (contrôlé).
"""
import sys, os, json, hashlib

src_path, out_path = sys.argv[1], sys.argv[2]
s = open(src_path, encoding='utf-8').read()
here = os.path.dirname(os.path.abspath(__file__))

def blocs(t):
    return [hashlib.sha256(l.encode()).hexdigest() for l in t.split('\n') if l.startswith(('const PAGES=', 'window.__BRH_MOD=', 'const SHIM='))]
avant = blocs(s)
assert len(avant) == 3, 'source inattendue'
fins = s.lower().count('</script')

def rep(a, b):
    global s
    n = s.count(a)
    assert n == 1, 'remplacement attendu une fois, trouvé %d fois : %s' % (n, a[:90])
    s = s.replace(a, b)

JS = open(os.path.join(here, 'simulation_v46.js'), encoding='utf-8').read()
assert '</script' not in JS.lower()

rep('<!-- Version C 3.0 — 26/11/2026 · démo V4.1 (parcours A et B) en ligne : Mistral, SIRET réel, lead.php ; fichier produit par _source/construire.sh, ne pas modifier à la main -->',
    '<!-- Version C 3.1 — 12/12/2026 · simulation du diagnostic aux valeurs standard de la démo V4.6 (reprend la C 3.0 du 26/11/2026 : démo V4.1 en ligne, Mistral, SIRET réel, lead.php) ; fichier produit par _source/construire.sh, ne pas modifier à la main -->')
rep('const STAMP="26/11/2026 · C 3.0 en ligne (démo V4.1) · parcours A et B";',
    'const STAMP="12/12/2026 · C 3.1 en ligne (démo V4.1, simulation V4.6) · parcours A et B";')
i = s.index("const JFL_TAG='<script>'+"); j = s.index('\n', i)
s = s[:j + 1] + "const SIM_TAG='<script>'+" + json.dumps(JS).replace('</', '<\\/') + "+'<\\/script>';   /* C 3.1 : simulation du diagnostic aux valeurs standard V4.6, simulation_v46.js */\n" + s[j + 1:]
rep("+DOSSIER_TAG+PREC_TAG+V4_TAG+JFL_TAG);", "+DOSSIER_TAG+PREC_TAG+V4_TAG+JFL_TAG+SIM_TAG);")

assert blocs(s) == avant, 'PAGES, __BRH_MOD ou SHIM modifiés : interdit'
assert s.lower().count('</script') == fins, 'balise de fin de script ajoutée : interdit'
open(out_path, 'w', encoding='utf-8').write(s)
print('écrit', out_path, len(s.encode('utf-8')), 'octets')
