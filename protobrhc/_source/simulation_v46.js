/* Version C 3.1 — 12/12/2026 · simulation du diagnostic (site A « Priorité 4 besoins ») chiffrée avec les valeurs standard de la démo hors ligne V4.6 · historique : VERSIONS.md */
/* ==============================================================
   SIMULATION V4.6 DANS LE DIAGNOSTIC — demande de David CHARRETIER du 12/12/2026
   « Affiner la partie simulation en reprenant les éléments chiffrés de la démo C hors ligne V4.6, sans rien changer
   d'autre (valeurs chiffrées standard) ».
     1. Pavé de gauche : « Estimation du gain fiscal annuel (par rapport à une augmentation de salaire du même montant) ».
        Gain fiscal = ce que coûterait une augmentation de salaire apportant le même net au salarié, moins le coût du
        dispositif, pour tous les salariés (même règle que l'économie « vs hausse de salaire » du devis).
     2. Pavé de droite : valeur nette pour chaque salarié des dispositifs retenus (au lieu de 400 € par dispositif).
     3. « Voir le détail par dispositif » : une ligne par offre de la V4.6 (santé, prévoyance, pouvoir d'achat, épargne
        salariale, retraite), avec l'offre standard retenue, le coût pour l'entreprise, le net pour le salarié, le coût
        d'une augmentation au même net et le gain fiscal ; total et hypothèses de calcul.
     4. (12/12, 2e demande) « Comment lire votre gain fiscal ? » sous les deux pavés : définition du gain fiscal, souvent
        mal compris, et exemple chiffré avec la simulation (« si vous deviez augmenter vos salariés de XX € net, cela vous
        coûterait YYYY €, dont ZZZ € de charges patronales »), décomposé jusqu'au gain.
     5. L'assistant IA (Mistral, via ia.php) reçoit la définition, l'exemple chiffré, les hypothèses et le détail par
        dispositif (gain_fiscal_explication, detail_simulation) pour expliquer le résultat dans le détail ; sans IA, la
        réponse de repli donne la même explication.
     6. (12/12, 3e demande) Graphique « vos dispositifs ou une augmentation de salaire ? » dans l'encadré : pour le même net
        par salarié, la barre de l'augmentation (net, impôt, charges salariales, charges patronales) et celle des
        dispositifs (net, prélèvements, frais), à la même échelle ; la différence hachurée est le gain fiscal.
     7. (12/12, 3e demande) Label RH (label-brh.html) : à la fin du calcul, la même simulation (pavés, encadré, graphique,
        détail) sur les offres que le dirigeant ne propose pas encore d'après ses réponses ; elle remplace les montants
        d'exemple fixes du bloc « Vos avantages fiscaux et sociaux ». L'assistant IA reçoit aussi cette simulation.
   Règles et valeurs : celles de la V4.6 (p46_modele.js / p46_modele2.js), aux valeurs standard (STD), convention
   non précisée (socle légal), aucun cadre déclaré, obligations hors comparaison. Un dispositif compte toujours dès
   que sa priorité dépasse 1 (seuil du socle inchangé).
   Aucune page ni aucun module n'est modifié : cette couche remplace, une fois la page chargée, les fonctions
   calculateFiscalGain et renderGainDetail du diagnostic et complète updateGain et saveProfile. Tout ce qui lit
   calculateFiscalGain (assistant IA, demandes transmises, Mon dossier BRH, gain à 0 € de diag-effectif.js) reprend
   donc les mêmes montants ; les montants envoyés à l'assistant IA sont alignés (BRH_IA.run).
   ============================================================== */
(function () {
  var W = window, D = document;
  var PAGE = String(W.__REAL_PAGE || W.__PAGE || W.BRH_PAGE || '').toLowerCase();
  if ((PAGE !== 'diagnostic.html' && PAGE !== 'label-brh.html') || W.BRH_SIM46) return;
  var LABEL = PAGE === 'label-brh.html';

  /* ---------- valeurs de référence de la V4.6 ---------- */
  var H = { sal: 30000, patr: 0.42, ir: 0.075, salC: 0.22, csg: 0.097, PASS: 48060, TR_MAX: 7.32 };
  var STD = {
    sante: { sNiv: 'opt', sPart: 0.6, fam: 'isole', struct: 'unique', disp: 0 },
    prev: { pNiv: 'conv', pop: 'tous', pPart: 1 },
    achat: { tr: 10, trp: 0.5, trn: 20, cad: 0 },
    epargne: { epForm: 'auto', inter: 300, abPee: 200, partV: false, ppv: 0 },
    retraite: { rtForm: 'amundi', abPer: 200, rtTaux: 2, gest: 'pilotee' }
  };
  var CCN = { sMin: 0.5, pTous: false };   /* convention non précisée : socle légal (V4.6, clé « nsp ») */
  var OF = [
    { k: 'sante', ax: 'protection', nom: 'Protéger — complémentaire santé', fil: 'CA Assurances' },
    { k: 'prev', ax: 'protection', nom: 'Protéger — prévoyance', fil: 'CA Assurances' },
    { k: 'achat', ax: 'pouvoirAchat', nom: 'Pouvoir d’achat — titres-restaurant', fil: 'Worklife' },
    { k: 'epargne', ax: 'partageValeur', nom: 'Partager la valeur — épargne salariale', fil: 'Amundi / CA Titres' },
    { k: 'retraite', ax: 'retraite', nom: 'Préparer la retraite — PER COL', fil: 'Amundi / CA Titres' }
  ];
  var FORML = { decouverte: 'Formule Découverte (PEI)', integrale: 'Formule Intégrale', convergence: 'Formule Convergence (PEI + PER COL-I)' };
  var rS = (1 / (1 + H.patr)) * (1 - H.salC) * (1 - H.ir);   /* net en poche pour 1 € de coût salarial */
  var COUT_EURO_NET = Math.round(1 / rS * 100) / 100;        /* 1,97 € */

  function seuil() { try { return (typeof CONFIG === 'object' && CONFIG && CONFIG.activationThreshold != null) ? +CONFIG.activationThreshold : 1; } catch (e) { return 1; } }
  function formules(c, iV, iR) {
    var amu = iR && c.rtForm !== 'caa', ef = !iV ? '' : (c.epForm || 'auto');
    if (ef === 'auto') ef = amu ? 'convergence' : 'decouverte';
    else if (ef === 'convergence' && !amu) ef = 'decouverte';
    var rf = !iR ? '' : (c.rtForm === 'caa' ? 'caa' : (ef === 'convergence' ? 'convergence' : 'integrale'));
    return { ef: ef, rf: rf };
  }
  function fraisAmundi(F, n, opsI, opsD) {
    var Fa = W.fraisFormuleAmundi, f = function (k, o) { try { if (typeof Fa === 'function') { var r = Fa(k, o); if (r) return r.montant; } } catch (e) {}
      if (k === 'decouverte') return 99 + 4 * o.n + 49 * (o.ops || 0);
      if (k === 'convergence') return 199 + 8 * Math.max(0, o.n - 10);
      var deux = k === 'integrale_deux', ne = k === 'integrale_retraite' ? 0 : o.n, nr = k === 'integrale_epargne' ? 0 : o.n, oe = Math.max(1, o.ops || 0);
      return (deux ? 199 : 170) + 8 * (ne + nr) + 4 * (ne * oe + nr); };
    if (F.ef === 'convergence') return { ep: f('convergence', { n: n }), ret: 0 };
    if (F.ef === 'integrale' && F.rf === 'integrale') return { ep: f('integrale_deux', { n: n, ops: opsI, nRet: n }), ret: 0 };
    return { ep: F.ef === 'decouverte' ? f('decouverte', { n: n, ops: opsD }) : F.ef === 'integrale' ? f('integrale_epargne', { n: n, ops: opsI }) : 0,
      ret: F.rf === 'integrale' ? f('integrale_retraite', { n: n }) : 0 };
  }

  /* ---------- modèle de la V4.6 (p46_modele2.js), valeurs standard, par salarié et par an ---------- */
  /* incl (facultatif, Label RH) : offres simulées une à une { sante, prev, achat, epargne, retraite } ; sinon d'après les priorités */
  function simuler(nb, pr, incl) {
    pr = pr || {};
    var cfg = Object.assign({}, STD.sante, STD.prev, STD.achat, STD.epargne, STD.retraite);
    var eff = Math.max(0, parseInt(nb || 0, 10) || 0), nCad = 0, effC = Math.max(1, eff), s = seuil();
    var on = function (ax) { return Number(pr[ax]) > s; };
    var iS = on('protection'), iP = iS, iA = on('pouvoirAchat'), iV = on('partageValeur'), iR = on('retraite');
    if (incl) { iS = !!incl.sante; iP = !!incl.prev; iA = !!incl.achat; iV = !!incl.epargne; iR = !!incl.retraite; }
    var sal = H.sal, tA = Math.min(sal, H.PASS), sPartEff = Math.max(cfg.sPart, CCN.sMin > 0.5 ? 0.6 : 0.5);
    /* santé : au-delà du socle légal (obligations hors comparaison) */
    var TS = { ccn: 45, opt: 60, renf: 80 }, coef = cfg.fam === 'famille_obl' ? (cfg.struct === 'multiple' ? 1.5 : 2.1) : 1;
    var disp = Math.min(Math.max(0, Math.floor(+cfg.disp || 0)), eff), couv = eff ? (eff - disp) / eff : 1;
    var santeEmp = TS[cfg.sNiv] * coef * 12 * sPartEff * couv, santeBase = TS.ccn * CCN.sMin * 12 * couv;
    /* prévoyance */
    var pp = +cfg.pPart || 1, renf = cfg.pNiv === 'renf';
    var parCadre = renf ? Math.max(0.022 * pp * sal, 0.015 * tA) : 0.015 * tA;
    var prevEmp = (nCad * parCadre + (cfg.pop === 'cadres' ? 0 : (eff - nCad) * sal * (renf ? 0.013 : 0.008) * pp)) / effC;
    var prevBase = (nCad * 0.015 * tA + (CCN.pTous ? (eff - nCad) * sal * 0.008 : 0)) / effC;
    var santeCh = iS ? Math.max(0, santeEmp - santeBase) : 0, prevCh = iP ? Math.max(0, prevEmp - prevBase) : 0;
    var fsP = eff >= 11 ? 0.08 : 0;
    var santeCout = santeCh * (1 + fsP), santeVal = santeCh * (1 - H.csg) * (1 - H.ir), prevCout = prevCh * (1 + fsP), prevVal = prevCh * (1 - H.csg);
    /* pouvoir d'achat : titres-restaurant (frais Worklife 12 € par salarié et par an) */
    var JOURS = (cfg.trn || 20) * 12, trPat = cfg.tr * cfg.trp, trExo = Math.min(trPat, H.TR_MAX), trExc = Math.max(0, trPat - H.TR_MAX);
    var titresCout = (iA && cfg.tr) ? (trExo + trExc * (1 + H.patr)) * JOURS : 0, titresVal = (iA && cfg.tr) ? (trExo + trExc * (1 - H.salC) * (1 - H.ir)) * JOURS : 0;
    var cad = iA ? cfg.cad : 0, achatFrais = (iA && (cfg.tr || cfg.cad)) ? 12 : 0, achatCout = titresCout + cad + achatFrais, achatVal = titresVal + cad;
    /* épargne salariale et retraite (formules et frais Amundi du devis) */
    var F = formules(cfg, iV, iR);
    var fsI = eff >= 250 ? 0.20 : 0, fsA = eff >= 50 ? 0.20 : 0, fsR = eff >= 50 ? 0.16 : 0;
    var inter = iV ? cfg.inter : 0, abPee = iV ? cfg.abPee : 0, ppv = iV ? (+cfg.ppv || 0) : 0, partV = iV && !!cfg.partV && F.ef !== 'decouverte', partVerse = inter + abPee;
    var opsI = (inter > 0 ? 1 : 0) + (partV ? 1 : 0) + (ppv > 0 ? 1 : 0), opsD = (inter > 0 ? 1 : 0) + (ppv > 0 ? 1 : 0);
    var fr = fraisAmundi(F, effC, opsI, opsD), partFrais = iV ? fr.ep / effC : 0, retFrais = iR ? fr.ret / effC : 0;
    var abPer = iR && F.rf !== 'caa' ? cfg.abPer : 0, retCot = iR && F.rf === 'caa' ? (+cfg.rtTaux || 2) / 100 * sal : 0;
    var partCout = inter * (1 + fsI) + abPee * (1 + fsA) + ppv + partFrais, partVal = partVerse * (1 - H.csg) + ppv;
    var retCout = abPer * (1 + fsR) + retCot * 1.20 + retFrais, retVal = (abPer + retCot) * (1 - H.csg);

    var fx = { sante: [iS, santeCout, santeVal, 0], prev: [iP, prevCout, prevVal, 0], achat: [iA, achatCout, achatVal, achatFrais], epargne: [iV, partCout, partVal, partFrais], retraite: [iR, retCout, retVal, retFrais] };
    var e2 = function (x) { return (Math.round(x * 100) / 100).toFixed(2).replace('.', ',').replace(',00', '') + ' €'; };
    var nf = function (x) { return Math.round(x).toLocaleString('fr-FR') + ' €'; };
    var pct = function (x) { return Math.round(x * 100) + ' %'; };
    var DESC = {
      sante: 'Niveau Optimal, 60 € par mois, payée à ' + pct(sPartEff) + ' par l’entreprise, salarié seul ; au-delà du socle légal (panier de soins, 50 % de 45 € par mois)',
      prev: 'Conforme à votre convention : tous les salariés, payée à 100 % par l’entreprise (0,8 % du salaire)',
      achat: 'Titres-restaurant de ' + e2(cfg.tr) + ', payés à ' + pct(cfg.trp) + ' par l’entreprise, ' + cfg.trn + ' par mois ; frais Worklife 12 € par salarié et par an',
      epargne: (FORML[F.ef] || FORML[formules(cfg, true, iR).ef]) + ' : intéressement ' + nf(cfg.inter) + ', abondement ' + nf(cfg.abPee),
      retraite: (FORML[F.rf] || FORML[formules(cfg, iV, true).rf]) + ' : abondement ' + nf(cfg.abPer) + ', gestion pilotée'
    };
    var offres = OF.map(function (o) {
      var x = fx[o.k], actif = !!x[0] && eff > 0, cout = actif ? x[1] : 0, val = actif ? x[2] : 0, aug = val / rS;
      var gainSal = actif ? Math.max(0, aug - cout) : 0;
      return { k: o.k, ax: o.ax, nom: o.nom, fil: o.fil, desc: DESC[o.k], actif: actif, cout: cout, val: val, frais: actif ? x[3] : 0, aug: actif ? aug : 0, gainSal: gainSal, gain: Math.round(gainSal * eff) };
    });
    var details = { protection: 0, partageValeur: 0, pouvoirAchat: 0, retraite: 0 };
    offres.forEach(function (o) { details[o.ax] += o.gain; });
    var tot = { cout: 0, val: 0, aug: 0, gainSal: 0, frais: 0 };
    offres.forEach(function (o) { tot.cout += o.cout; tot.val += o.val; tot.aug += o.aug; tot.gainSal += o.gainSal; tot.frais += o.frais; });
    var total = 0; Object.keys(details).forEach(function (k) { total += details[k]; });
    return { total: total, details: details, n: eff, offres: offres, tot: tot, parSalarie: Math.round(tot.val), F: F, fsP: fsP };
  }

  /* ia.php coupe chaque texte à 300 caractères : textes courts, montants en nombres */
  var REGLE = 'simulation du portail aux valeurs standard (démo V4.6), montants par an : pour chaque dispositif prioritaire (priorité > 1), coût pour l’entreprise, net pour le salarié et gain fiscal ; voir gain_fiscal_explication et detail_simulation';
  var DEF = 'Le « gain fiscal » est ce qu’une augmentation de salaire apportant le même net coûterait en plus à l’entreprise, pour tous les salariés.';
  var POURQUOI = 'Un euro de salaire supporte les charges patronales (42 % du brut), les charges salariales (22 %) et l’impôt sur le revenu (7,5 % en moyenne) : 1 € net coûte ' + String(COUT_EURO_NET).replace('.', ',') + ' € à l’entreprise. Les dispositifs sont en grande partie exonérés de cotisations sociales.';
  /* exemple chiffré : l'augmentation de salaire qui apporterait à tous les salariés le même net que les dispositifs */
  function exemple(r) {
    var n = r.n, net = Math.round(r.tot.val * n), cout = Math.round(r.tot.aug * n), brut = Math.round(cout / (1 + H.patr)), salC = Math.round(brut * H.salC);
    var netSal = Math.round(r.tot.val), augSal = Math.round(r.tot.aug), brutSal = Math.round(r.tot.aug / (1 + H.patr)), salCSal = Math.round(brutSal * H.salC);
    return { n: n, netSal: netSal, net: net, cout: cout, brut: brut, patr: cout - brut, salC: salC, ir: brut - salC - net, dispositifs: cout - r.total, gain: r.total,
      /* par salarié (montants arrondis à l'euro, comme dans le tableau) */
      augSal: augSal, brutSal: brutSal, patrSal: augSal - brutSal, salCSal: salCSal, irSal: brutSal - salCSal - netSal, dispSal: Math.round(r.tot.cout),
      fraisSal: Math.round(r.tot.frais), prelSal: Math.max(0, Math.round(r.tot.cout) - netSal - Math.round(r.tot.frais)), gainSalArr: Math.round(r.tot.aug) - Math.round(r.tot.cout) };
  }
  var nfE = function (v) { return new Intl.NumberFormat('fr-FR').format(Math.round(v)) + ' €'; };
  function phraseExemple(e) {
    return 'Si vous deviez augmenter ' + (e.n > 1 ? 'vos ' + e.n + ' salariés de ' + nfE(e.netSal) + ' net chacun' : 'votre salarié de ' + nfE(e.netSal) + ' net') + ' par an, cela vous coûterait '
      + nfE(e.cout) + ' par an, dont ' + nfE(e.patr) + ' de charges patronales.';
  }
  function fsTxt(n, k) {
    if (k === 'sante' || k === 'prev') return n >= 11 ? 'forfait social 8 %' : 'pas de forfait social (moins de 11 salariés)';
    if (k === 'epargne') return n >= 250 ? 'forfait social 20 % sur l’intéressement et l’abondement' : n >= 50 ? 'forfait social 20 % sur l’abondement' : 'pas de forfait social (moins de 50 salariés)';
    if (k === 'retraite') return n >= 50 ? 'forfait social 16 % sur l’abondement' : 'pas de forfait social (moins de 50 salariés)';
    return '';
  }
  var PREL = {
    sante: function (n) { return 'CSG-CRDS 9,7 % et impôt sur le revenu sur la part de l’entreprise ; ' + fsTxt(n, 'sante'); },
    prev: function (n) { return 'CSG-CRDS 9,7 % ; ' + fsTxt(n, 'prev'); },
    achat: function () { return 'part de l’entreprise exonérée jusqu’à 7,32 € par titre (2026) ; frais Worklife 12 € par salarié et par an'; },
    epargne: function (n) { return 'CSG-CRDS 9,7 % ; ' + fsTxt(n, 'epargne') + ' ; frais Amundi du barème du devis'; },
    retraite: function (n) { return 'CSG-CRDS 9,7 % ; ' + fsTxt(n, 'retraite') + ' ; frais Amundi du barème du devis'; }
  };
  /* données transmises à l'assistant IA (ia.php : actions « explique » et « julia ») */
  function donneesIA(r) {
    var e = exemple(r);
    return {
      gain_fiscal_explication: { definition: DEF, exemple: phraseExemple(e), pourquoi: POURQUOI,
        calcul: 'gain fiscal = coût pour l’entreprise de l’augmentation de salaire au même net − coût des dispositifs',
        nombre_de_salaries: e.n, cout_par_euro_net: COUT_EURO_NET,
        par_salarie: { augmentation_nette: e.netSal, cout_augmentation_pour_entreprise: e.augSal, salaire_brut: e.brutSal, charges_patronales: e.patrSal,
          charges_salariales: e.salCSal, impot_sur_le_revenu: e.irSal, cout_des_dispositifs: e.dispSal },
        tous_salaries: { augmentation_nette: e.net, cout_augmentation_pour_entreprise: e.cout, salaire_brut: e.brut, charges_patronales: e.patr,
          charges_salariales: e.salC, impot_sur_le_revenu: e.ir, cout_des_dispositifs: e.dispositifs, gain_fiscal_annuel: e.gain },
        hypotheses: { salaire_brut_moyen: H.sal, charges_patronales_pct_du_brut: 42, charges_salariales_pct_du_brut: 22, impot_revenu_taux_moyen_pct: 7.5, csg_crds_pct: 9.7,
          valeurs: 'valeurs standard de la démo V4.6 : convention collective à préciser (socle légal), aucun cadre déclaré, obligations santé et prévoyance hors comparaison' } },
      detail_simulation: r.offres.filter(function (x) { return x.actif; }).map(function (x) {
        return { dispositif: x.nom, offre_standard: x.desc, fournisseur: x.fil, cout_entreprise_par_salarie: Math.round(x.cout), net_salarie: Math.round(x.val),
          augmentation_meme_net_par_salarie: Math.round(x.aug), gain_fiscal_par_salarie: Math.round(x.gainSal), gain_fiscal_total: x.gain, prelevements: PREL[x.k](r.n) }; })
    };
  }
  W.BRH_SIM46 = { version: '3.1', page: PAGE, simuler: simuler, exemple: exemple, donneesIA: donneesIA, STD: STD, H: H, rS: rS, regle: REGLE, definition: DEF };

  /* ---------- feuille de style ---------- */
  var st = D.createElement('style'); st.id = 'sim46C';
  st.textContent = '.gain .g-lab .c31-sous{display:block;font-weight:400;font-size:.82em;opacity:.88;margin-top:2px}'
    + '.gdet .c31-sc{overflow-x:auto;margin-bottom:6px}.gdet .c31-sc table{min-width:860px;margin-bottom:6px}'
    + '.gdet th.n{text-align:right;white-space:nowrap}.gdet th:first-child{width:34%}.gdet td .c31-d{display:block;margin-top:3px;font-size:.76rem;line-height:1.35;color:var(--slate,#5c6b64);font-weight:400}'
    + '.gdet td .c31-f{display:inline-block;margin-top:4px;font-size:.68rem;font-weight:600;color:var(--green,#065145);background:var(--mint,#e9f1ea);border-radius:999px;padding:1px 8px}'
    + '.gdet tr.off .c31-f{color:var(--slate,#5c6b64);background:#f1f4f2}.gdet td{vertical-align:top}'
    + '.gdet tr.c31-tot td{border-top:2px solid var(--line-2,#dfe6e2);font-weight:700;color:var(--ink,#233029)}.gdet tr.c31-tot td.n{color:var(--green,#065145)}'
    + '.c31-explic{background:#f3f8f5;border:1px solid var(--line,#e7ece9);border-left:4px solid var(--lime,#8fb822);border-radius:14px;padding:14px 18px;font-size:.9rem;line-height:1.5;color:var(--ink,#233029)}'
    + '.c31-explic[hidden]{display:none}.c31-explic .c31-et{display:block;font-family:var(--fh,inherit);font-size:1rem;color:var(--green,#065145);margin-bottom:4px}'
    + '.c31-explic p{margin:0 0 6px}.c31-explic ul{margin:4px 0 6px;padding-left:20px}.c31-explic li{margin:2px 0}.c31-explic .c31-en{margin:6px 0 0;font-size:.8rem;color:var(--slate,#5c6b64)}'
    + '.c31-graph{background:#fff;border:1px solid var(--line,#e7ece9);border-radius:12px;padding:12px 16px 10px;margin:8px 0 10px}'
    + '.c31-gt{font-family:var(--fh,inherit);font-weight:600;font-size:.9rem;color:var(--green,#065145);margin:0 0 8px}'
    + '.c31-row{display:grid;grid-template-columns:210px 1fr;gap:12px;align-items:center;margin:8px 0}.c31-rl b{display:block;font-size:.86rem;line-height:1.25}.c31-rl span{display:block;font-size:.78rem;color:var(--slate,#5c6b64)}'
    + '.c31-bar{display:flex;height:32px;border-radius:8px;overflow:hidden;background:#f1f4f2}'
    + '.c31-bar i{display:flex;align-items:center;justify-content:center;font-style:normal;font-size:.72rem;font-weight:600;color:#14301f;white-space:nowrap;overflow:hidden;min-width:0}'
    + '.c31-bar i.c31-dk{color:#fff}.c31-bar i.c31-gap{background:repeating-linear-gradient(45deg,#f3f9e6 0 6px,#e3f0c3 6px 12px);box-shadow:inset 0 0 0 2px var(--lime,#8fb822);color:var(--green,#065145);font-size:.76rem;border-radius:0 8px 8px 0}'
    + '.c31-leg{display:flex;flex-wrap:wrap;gap:4px 16px;font-size:.76rem;color:var(--slate,#5c6b64);margin:4px 0 2px}.c31-leg span{display:inline-flex;align-items:center;gap:6px}.c31-leg i{width:11px;height:11px;border-radius:3px;display:inline-block}'
    + '.c31-leg i.c31-lg{background:repeating-linear-gradient(45deg,#f3f9e6 0 3px,#e3f0c3 3px 6px);box-shadow:inset 0 0 0 1.5px var(--lime,#8fb822)}'
    + '.c31-gs{margin:6px 0 0;font-size:.84rem;color:var(--ink,#233029)}.c31-gs b{color:var(--green,#065145)}'
    + '@media(max-width:700px){.c31-row{grid-template-columns:1fr;gap:4px}}'
    + '#c31-label-sim{margin:6px 0 16px}#c31-label-sim .c31-lh{font-family:var(--fh,inherit);font-size:1.12rem;color:var(--green,#065145);margin:0 0 4px}#c31-label-sim .c31-lp{margin:0 0 4px;font-size:.9rem;color:var(--slate,#5c6b64)}'
    + '#c31-label-sim .c31-chips{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}#c31-label-sim .c31-chips span{font-size:.78rem;font-weight:600;border-radius:999px;padding:3px 10px;background:var(--mint,#e9f1ea);color:var(--green,#065145)}#c31-label-sim .c31-chips span.ok{background:#f1f4f2;color:var(--slate,#5c6b64);font-weight:500}'
    + '#c31-label-sim .c31-tiles{display:grid;grid-template-columns:1.15fr 1fr;gap:16px;margin:12px 0}'
    + '#c31-label-sim .c31-tile{border-radius:18px;padding:20px 22px;display:flex;flex-direction:column;gap:4px}#c31-label-sim .c31-tile.f{background:linear-gradient(135deg,var(--green,#065145) 0%,var(--banner,#016265) 100%);color:#fff}'
    + '#c31-label-sim .c31-tile.s{background:var(--mint-2,#eef4ef);color:var(--green,#065145)}#c31-label-sim .c31-tile .l{font-family:var(--fh,inherit);font-weight:600;font-size:.95rem;line-height:1.3}'
    + '#c31-label-sim .c31-tile .l .c31-sous{display:block;font-weight:400;font-size:.82em;opacity:.88;margin-top:2px}#c31-label-sim .c31-tile .v{font-family:var(--fh,inherit);font-weight:700;font-size:1.9rem;line-height:1.15}#c31-label-sim .c31-tile .u{font-size:.84rem;opacity:.88}'
    + '#c31-label-sim .gdet{margin-top:14px;background:#fff;border:1px solid var(--line,#e7ece9);border-radius:12px;padding:0 16px}#c31-label-sim .gdet>summary{cursor:pointer;padding:12px 0;font-family:var(--fh,inherit);font-weight:600;font-size:.92rem;color:var(--green,#065145)}'
    + '#c31-label-sim .gdet table{width:100%;border-collapse:collapse;font-size:.86rem}#c31-label-sim .gdet th,#c31-label-sim .gdet td{text-align:left;padding:7px 6px;border-top:1px solid var(--line,#e7ece9)}'
    + '#c31-label-sim .gdet th{font-size:.74rem;text-transform:uppercase;letter-spacing:.03em;color:var(--slate,#5c6b64);font-weight:600}#c31-label-sim .gdet td.n{text-align:right;white-space:nowrap;font-weight:600;color:var(--green,#065145)}'
    + '#c31-label-sim .gdet td:nth-child(2){white-space:nowrap}#c31-label-sim .gdet tr.off td{color:var(--slate,#5c6b64);font-weight:400}#c31-label-sim .gdet p{font-size:.76rem;color:var(--slate,#5c6b64);margin:0 0 12px}'
    + '@media(max-width:960px){#c31-label-sim .c31-tiles{grid-template-columns:1fr}}'
    + '#c31-explic{grid-column:1/-1;background:#f3f8f5;border:1px solid var(--line,#e7ece9);border-left:4px solid var(--lime,#8fb822);border-radius:14px;padding:14px 18px;font-size:.9rem;line-height:1.5;color:var(--ink,#233029)}'
    + '#c31-explic[hidden]{display:none}#c31-explic .c31-et{display:block;font-family:var(--fh,inherit);font-size:1rem;color:var(--green,#065145);margin-bottom:4px}'
    + '#c31-explic p{margin:0 0 6px}#c31-explic ul{margin:4px 0 6px;padding-left:20px}#c31-explic li{margin:2px 0}#c31-explic .c31-en{margin:6px 0 0;font-size:.8rem;color:var(--slate,#5c6b64)}'
    + '.gdet .c31-calc{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:6px 22px;background:#f3f8f5;border-radius:10px;padding:10px 14px;margin:0 0 12px}.gdet .c31-calc p{margin:0}';
  (D.head || D.documentElement).appendChild(st);

  /* ---------- branchement sur le diagnostic, une fois la page chargée ---------- */
  var $ = function (id) { return D.getElementById(id); };
  function lab(sel, html) { var g = D.querySelector ? D.querySelector(sel) : null; if (g && g.innerHTML !== html) g.innerHTML = html; }
  function libelles() {
    lab('.gain-fisc .g-lab', 'Estimation du gain fiscal annuel<span class="c31-sous">(par rapport à une augmentation de salaire du même montant)</span>');
  }
  var nbsp = function (h) { return h.replace(/(\d) (\d{3})/g, '$1\u00a0$2').replace(/ (€|%)/g, '\u00a0$1'); };   /* espaces insécables : « 30 000 € », « 9,7 % » */
  var pc = function (x, t) { return (t > 0 ? Math.max(0, Math.min(100, x / t * 100)) : 0).toFixed(2) + '%'; };
  /* graphique « vos dispositifs ou une augmentation de salaire ? » : par salarié et par an, même échelle pour les deux barres */
  function graphique(e) {
    var T = e.augSal, seg = function (v, col, txt, dk) { return '<i style="width:' + pc(v, T) + ';background:' + col + '"' + (dk ? ' class="c31-dk"' : '') + ' title="' + txt + ' : ' + nfE(v) + '">' + (v / T >= 0.13 ? nfE(v) : '') + '</i>'; };
    var gap = e.gainSalArr;
    var A = [[e.netSal, '#8fb822', 'Net pour le salarié'], [e.irSal, '#c9d3ce', 'Impôt sur le revenu'], [e.salCSal, '#aab7b0', 'Charges salariales'], [e.patrSal, '#5f7068', 'Charges patronales', 1]];
    var B = [[e.netSal, '#8fb822', 'Net pour le salarié'], [e.prelSal, '#d6e3dc', 'Prélèvements sur vos dispositifs (CSG-CRDS, forfait social, impôt)']].concat(e.fraisSal > 0 ? [[e.fraisSal, '#e8ece9', 'Frais de service']] : []);
    var leg = A.concat(B.slice(1)).map(function (x) { return '<span><i style="background:' + x[1] + '"></i>' + x[2] + ' ' + nfE(x[0]) + '</span>'; }).join('')
      + '<span><i class="c31-lg"></i><b style="color:var(--green,#065145)">Gain fiscal ' + nfE(gap) + '</b></span>';
    var aria = 'Par salarié et par an, pour ' + nfE(e.netSal) + ' net : une augmentation de salaire coûte ' + nfE(e.augSal) + ' à l’entreprise, vos dispositifs ' + nfE(e.dispSal) + ' ; différence ' + nfE(gap) + '.';
    return '<div class="c31-graph" role="img" aria-label="' + aria + '"><p class="c31-gt">Vos dispositifs ou une augmentation de salaire ? Pour le même net de ' + nfE(e.netSal) + ' par salarié et par an</p>'
      + '<div class="c31-row" data-barre="augmentation"><div class="c31-rl"><b>Augmentation de salaire</b><span>coût pour l’entreprise : ' + nfE(e.augSal) + '</span></div><div class="c31-bar">'
      + A.map(function (x) { return seg(x[0], x[1], x[2], x[3]); }).join('') + '</div></div>'
      + '<div class="c31-row" data-barre="dispositifs"><div class="c31-rl"><b>Vos dispositifs</b><span>coût pour l’entreprise : ' + nfE(e.dispSal) + '</span></div><div class="c31-bar">'
      + B.map(function (x) { return seg(x[0], x[1], x[2]); }).join('')
      + '<i class="c31-gap" style="width:' + pc(gap, T) + '" title="Gain fiscal : ' + nfE(gap) + '">' + (gap / T >= 0.22 ? 'Gain fiscal : ' + nfE(gap) : gap / T >= 0.1 ? nfE(gap) : '') + '</i></div></div>'
      + '<div class="c31-leg">' + leg + '</div>'
      + '<p class="c31-gs">Les deux barres apportent le même net au salarié. La partie hachurée est votre <b>gain fiscal : ' + nfE(gap) + ' par salarié et par an</b>, soit <b>' + nfE(e.gain) + '</b> pour ' + (e.n > 1 ? 'vos ' + e.n + ' salariés' : 'votre salarié') + '.</p></div>';
  }
  /* contenu de l'encadré « Comment lire votre gain fiscal ? » (diagnostic et Label RH) */
  function explicationHTML(r, note) {
    var e = exemple(r);
    return nbsp('<b class="c31-et">Comment lire votre gain fiscal ?</b><p>' + DEF + '</p>'
      + graphique(e)
      + '<p><b>Exemple avec votre simulation :</b> ' + phraseExemple(e) + '</p>'
      + '<ul><li><b>Par salarié, l’augmentation de salaire</b> : ' + nfE(e.netSal) + ' net coûtent ' + nfE(e.augSal) + ' à l’entreprise, soit ' + nfE(e.brutSal) + ' de salaire brut et ' + nfE(e.patrSal) + ' de charges patronales ; '
      + 'sur ce brut, ' + nfE(e.salCSal) + ' de charges salariales et ' + nfE(e.irSal) + ' d’impôt sur le revenu sont prélevés.</li>'
      + '<li><b>Par salarié, vos dispositifs</b> : le même net de ' + nfE(e.netSal) + ' pour ' + nfE(e.dispSal) + ' (CSG-CRDS, forfait social et frais compris), car ils sont en grande partie exonérés de cotisations sociales.</li>'
      + '<li><b>' + (e.n > 1 ? 'Pour vos ' + e.n + ' salariés' : 'Pour votre salarié') + '</b> : ' + nfE(e.cout) + ' (augmentation) − ' + nfE(e.dispositifs) + ' (dispositifs) = <b>' + nfE(e.gain) + ' de gain fiscal par an</b>.</li></ul>'
      + '<p class="c31-en">' + note + ' Estimation indicative et non contractuelle.</p>');
  }
  /* « Comment lire votre gain fiscal ? » : sous les deux pavés (dans la grille #gains, sur toute la largeur) */
  function explication() {
    var g = $('gains'); if (!g) return;
    var b = $('c31-explic');
    if (!b) { b = D.createElement('div'); b.id = 'c31-explic'; b.className = 'c31-explic'; b.setAttribute('aria-live', 'polite'); g.appendChild(b); }
    var r = (typeof state === 'object' && state && state.resultsUnlocked) ? simuler(state.effectif, state.priorities) : null;
    if (!r || !(r.total > 0)) { b.hidden = true; b.innerHTML = ''; return; }
    b.hidden = false;
    b.innerHTML = explicationHTML(r, 'L’assistant IA peut vous détailler ce calcul, dispositif par dispositif : « Expliquez-moi mon estimation ».');
  }
  function majPaves() {
    libelles();
    explication();
    if (typeof state !== 'object' || !state || !state.resultsUnlocked) return;
    var r = simuler(state.effectif, state.priorities), nb = r.offres.filter(function (o) { return o.actif; }).length;
    var nAx = Object.keys(r.details).filter(function (k) { return r.details[k] > 0; }).length, n = r.n;
    var v = $('gain-value'), s = $('gain-sub'), v2 = $('gain2-value'), s2 = $('gain2-sub');
    if (v) v.textContent = new Intl.NumberFormat('fr-FR').format(r.total) + ' € / an';
    if (s) s.textContent = 'Pour l’entreprise — ' + n + ' salarié' + (n > 1 ? 's' : '') + ' × ' + nAx + ' dispositif' + (nAx > 1 ? 's' : '') + ' prioritaire' + (nAx > 1 ? 's' : '')
      + ', valeurs standard : ce qu’une augmentation de salaire apportant le même net coûterait en plus.';
    if (v2) v2.textContent = new Intl.NumberFormat('fr-FR').format(r.parSalarie) + ' € / salarié / an';
    if (s2) s2.textContent = 'Valeur nette pour chaque salarié : ' + nb + ' offre' + (nb > 1 ? 's' : '') + ' retenue' + (nb > 1 ? 's' : '') + ' (priorité > 1), valeurs standard.';
  }
  function detail() {
    var g = $('gains'); if (!g) return;
    var box = $('gains-detail');
    if (!box) { box = D.createElement('details'); box.id = 'gains-detail'; box.className = 'gdet'; g.insertAdjacentElement('afterend', box);
      box.addEventListener('toggle', function () { if (box.open && typeof track === 'function') track('gains_detail_open', {}); }); }
    var pr = state.priorities || {}, open = box.open;
    box.innerHTML = detailHTML(simuler(state.effectif, state.priorities), { col: 'Priorité', val: function (o) { return (pr[o.ax] || 1) + ' / 4'; }, quoi: 'prioritaire',
      intro: 'Un dispositif compte dès que sa priorité dépasse 1 ; « Protéger » comprend la santé et la prévoyance.' });
    box.open = open;
  }
  /* tableau « Voir le détail par dispositif » (diagnostic : colonne Priorité ; Label RH : colonne Chez vous) */
  function detailHTML(r, o2) {
    var n = r.n;
    var act = r.offres.filter(function (o) { return o.actif; }), nAx = Object.keys(r.details).filter(function (k) { return r.details[k] > 0; }).length;
    var cel = function (on, x) { return '<td class="n">' + (on ? nfE(x) : '—') + '</td>'; };
    var lignes = r.offres.map(function (o) {
      return '<tr class="' + (o.actif ? '' : 'off') + '" data-offre="' + o.k + '"><td>' + o.nom + '<span class="c31-d">' + o.desc + '</span><span class="c31-f">' + o.fil + '</span></td>'
        + '<td>' + o2.val(o) + '</td>' + cel(o.actif, o.cout) + cel(o.actif, o.val) + cel(o.actif, o.aug) + cel(o.actif, o.gainSal) + cel(o.actif, o.gain) + '</tr>';
    }).join('');
    var tot = act.length ? '<tr class="c31-tot"><td>Total — ' + nAx + ' dispositif' + (nAx > 1 ? 's' : '') + ' ' + o2.quoi + (nAx > 1 ? 's' : '') + ' (' + act.length + ' offre' + (act.length > 1 ? 's' : '') + ')</td><td></td>'
      + cel(1, r.tot.cout) + cel(1, r.tot.val) + cel(1, r.tot.aug) + cel(1, Math.round(r.tot.aug) - Math.round(r.tot.cout)) + '<td class="n">' + nfE(r.total) + '</td></tr>' : '';
    var fs = r.fsP ? 'forfait social 8 % dès 11 salariés' : 'pas de forfait social en dessous de 11 salariés';
    var html = '<summary>Voir le détail par dispositif</summary><div class="c31-sc"><table><thead><tr><th>Dispositif et offre standard</th><th>' + o2.col + '</th>'
      + '<th class="n">Coût entreprise<br>par salarié</th><th class="n">Net pour<br>le salarié</th><th class="n">Augmentation<br>au même net</th><th class="n">Gain fiscal<br>par salarié</th><th class="n">Gain fiscal<br>' + n + ' salarié' + (n > 1 ? 's' : '') + '</th></tr></thead><tbody>'
      + lignes + tot + '</tbody></table></div>'
      + '<p>' + o2.intro + ' Montants par an. Gain fiscal = coût d’une augmentation de salaire qui apporterait le même net au salarié, moins le coût du dispositif pour l’entreprise.</p>'
      + '<div class="c31-calc"><p><b>Augmentation de salaire</b> : 1 € net coûte ' + String(COUT_EURO_NET).replace('.', ',') + ' € à l’entreprise (charges patronales 42 % du brut, charges salariales 22 %, impôt sur le revenu au taux moyen de 7,5 % ; salaire brut moyen retenu : 30 000 €).</p>'
      + '<p><b>Santé et prévoyance</b> : obligations légales mises à part (convention à préciser avec votre expert) ; tarifs de démonstration ; CSG-CRDS 9,7 %, ' + fs + '.</p>'
      + '<p><b>Titres-restaurant</b> : part employeur exonérée jusqu’à 7,32 € par titre (2026).</p>'
      + '<p><b>Épargne et retraite</b> : sans cotisations sociales, CSG-CRDS 9,7 % ; forfait social selon l’effectif ; frais Amundi du barème du devis (Convergence quand l’épargne salariale et le PER sont retenus ensemble).</p></div>'
      + '<p>Valeurs standard, à affiner dans votre devis en ligne. Estimation indicative et non contractuelle, à confirmer avec votre expert Banque des RH.</p>';
    return nbsp(html);
  }

  /* l'assistant IA reçoit les mêmes montants que l'écran */
  function aligner(o, prof) {
    if (!o || typeof o !== 'object' || prof > 3) return;
    if (o.gain_pouvoir_achat_par_salarie !== undefined && typeof state === 'object' && state) {
      var r = simuler(state.effectif, state.priorities);
      o.gain_pouvoir_achat_par_salarie = r.parSalarie;
      if (o.regle_de_calcul !== undefined) o.regle_de_calcul = REGLE;
      if (r.total > 0) { var di = donneesIA(r); o.gain_fiscal_explication = di.gain_fiscal_explication; o.detail_simulation = di.detail_simulation; }
    }
    Object.keys(o).forEach(function (k) { if (o[k] && typeof o[k] === 'object' && !Array.isArray(o[k])) aligner(o[k], prof + 1); });
  }
  /* réponse de repli (ia.php indisponible ou sans clé Mistral) : même explication détaillée, avec les montants du portail */
  function repliGain(c, d) {
    var g = c && c.resultats && c.resultats.gain_fiscal_explication; if (!g) return d;
    var lignes = (c.resultats.detail_simulation || []).map(function (x) {
      return x.dispositif + ' : ' + nfE(x.cout_entreprise_par_salarie) + ' par salarié pour ' + nfE(x.net_salarie) + ' net, au lieu de ' + nfE(x.augmentation_meme_net_par_salarie) + ' par une augmentation, soit ' + nfE(x.gain_fiscal_total) + ' de gain par an'; });
    var ps = g.par_salarie || {}, ts = g.tous_salaries || {};
    var t = g.definition + ' Exemple avec votre simulation : ' + g.exemple + ' Par salarié, ' + nfE(ps.augmentation_nette) + ' net de salaire coûtent ' + nfE(ps.cout_augmentation_pour_entreprise)
      + ' à l’entreprise (dont ' + nfE(ps.charges_patronales) + ' de charges patronales), alors que vos dispositifs apportent le même net pour ' + nfE(ps.cout_des_dispositifs) + '. '
      + 'Pour tous vos salariés : ' + nfE(ts.cout_augmentation_pour_entreprise) + ' − ' + nfE(ts.cout_des_dispositifs) + ' = ' + nfE(ts.gain_fiscal_annuel) + ' de gain fiscal par an. ' + g.pourquoi;
    return { explication: c.scenario && d.explication ? d.explication + ' ' + t : t, points: lignes.slice(0, 5).concat(lignes.length ? [] : d.points || []),
      vigilance: 'Estimation indicative aux valeurs standard, à affiner dans votre devis et à confirmer avec votre expert Banque des RH.' };
  }
  /* question libre à l'assistant (action « julia ») sur le gain fiscal, sans IA : réponse de repli détaillée */
  var Q_GAIN = /gain\s+fiscal|avantages?\s+fiscau|économi|augmentation\s+de\s+salaire|charges\s+patronales|comment\s+(est\s+)?calcul|mon\s+estimation|ma\s+simulation/i;
  function donneesPage() {
    if (LABEL) return donneesLabel();
    if (typeof state !== 'object' || !state || !state.resultsUnlocked) return null;
    var r = simuler(state.effectif, state.priorities); if (!(r.total > 0)) return null;
    var di = donneesIA(r); return { gain_fiscal_annuel: r.total, gain_pouvoir_achat_par_salarie: r.parSalarie, gain_fiscal_explication: di.gain_fiscal_explication, detail_simulation: di.detail_simulation };
  }
  function repliJuliaGain(c, d) {
    var q = String((c && c.question) || ''); if (!Q_GAIN.test(q)) return d;
    var sp = donneesPage(); if (!sp) return d;
    var g = sp.gain_fiscal_explication, ps = g.par_salarie, ts = g.tous_salaries;
    var lignes = sp.detail_simulation.map(function (x) { return x.dispositif + ' : ' + nfE(x.cout_entreprise_par_salarie) + ' par salarié pour ' + nfE(x.net_salarie) + ' net (au lieu de ' + nfE(x.augmentation_meme_net_par_salarie) + ' en salaire), soit ' + nfE(x.gain_fiscal_total) + ' de gain par an'; });
    return { reponse: g.definition + (sp.offres_simulees ? ' Ici, la simulation porte sur les offres que vous ne proposez pas encore : ' + sp.offres_simulees.join(', ') + '.' : '')
        + '\nExemple avec votre simulation : ' + g.exemple
        + '\nPar salarié, ' + nfE(ps.augmentation_nette) + ' net de salaire coûtent ' + nfE(ps.cout_augmentation_pour_entreprise) + ' à l’entreprise, dont ' + nfE(ps.charges_patronales) + ' de charges patronales, alors que vos dispositifs apportent le même net pour ' + nfE(ps.cout_des_dispositifs) + '.'
        + '\n**Votre gain fiscal : ' + nfE(ts.gain_fiscal_annuel) + ' par an** (' + nfE(ts.cout_augmentation_pour_entreprise) + ' − ' + nfE(ts.cout_des_dispositifs) + '). Estimation indicative aux valeurs standard, à confirmer avec votre expert Banque des RH.',
      points: lignes.slice(0, 3), liens: (d && d.liens) || [], chiffres: true };
  }
  function brancherIA() {
    var IA = W.BRH_IA; if (!IA || typeof IA.run !== 'function') return false; if (IA.run.__sim46) return true;
    var run = IA.run; IA.run = function (action, ctx, repli) {
      try { if (LABEL) { var dl = donneesLabel(); if (dl && ctx && typeof ctx === 'object') ctx.simulation_du_portail = dl; } else aligner(ctx, 0); } catch (e) {}
      var a = [].slice.call(arguments);
      if (action === 'explique' && ctx && ctx.page === 'diagnostic' && typeof repli === 'function')
        a[2] = function (c) { var d = repli(c); try { return repliGain(c, d || {}); } catch (e) { return d; } };
      if (action === 'julia' && typeof repli === 'function')
        a[2] = function (c) { var d = repli(c); try { return repliJuliaGain(c, d); } catch (e) { return d; } };
      return run.apply(this, a);
    };
    IA.run.__sim46 = true; return true;
  }


  /* ======================= LABEL RH (label-brh.html) =======================
     Offres simulées = celles que le dirigeant ne propose pas encore, d'après ses réponses :
       q1 santé / prévoyance : « Non, aucune » → santé + prévoyance ; « L'une des deux seulement » → prévoyance (la
          complémentaire santé, obligatoire, est supposée en place) ; « Oui, les deux » → rien ;
       q2 retraite supplémentaire, q3 épargne salariale, q6 titres-restaurant : tout sauf « Oui » → offre simulée.
     (q4 PPV, q5 information, q7 mobilité, q8 bien-être : pas d'offre standard chiffrée dans la V4.6, non simulés.) */
  var QL = { sante: 'Complémentaire santé', prev: 'Prévoyance', achat: 'Titres-restaurant', epargne: 'Épargne salariale', retraite: 'Retraite collective (PER)' };
  function nonCouvertes(a) {
    a = a || {}; var v = function (k) { var x = Number(a[k]); return isNaN(x) ? 0 : x; };
    var incl = { sante: v('q1') === 0, prev: v('q1') < 2, achat: v('q6') < 2, epargne: v('q3') < 2, retraite: v('q2') < 2 };
    var ks = ['sante', 'prev', 'achat', 'epargne', 'retraite'];
    return { incl: incl, simulees: ks.filter(function (k) { return incl[k]; }), enPlace: ks.filter(function (k) { return !incl[k]; }), unSeul: v('q1') === 1 };
  }
  function simLabel() {
    var a = (typeof state === 'object' && state && state.answers) || {}, nc = nonCouvertes(a), n = parseInt(a.effectif, 10) || 0;
    return { nc: nc, n: n, r: simuler(n, {}, nc.incl) };
  }
  function sectionLabelHTML(L) {
    var r = L.r, nc = L.nc, n = L.n, nb = nc.simulees.length, sal = n > 1 ? 'vos ' + n + ' salariés' : 'votre salarié';
    var chips = '<div class="c31-chips">' + nc.simulees.map(function (k) { return '<span data-offre="' + k + '">' + QL[k] + '</span>'; }).join('')
      + nc.enPlace.map(function (k) { return '<span class="ok">Déjà en place : ' + QL[k] + '</span>'; }).join('') + '</div>';
    var tete = '<h3 class="c31-lh">Votre simulation sur les offres que vous ne proposez pas encore</h3>';
    if (!nb || !(r.total > 0)) return nbsp(tete + '<p class="c31-lp">' + (nb ? 'Indiquez le nombre de salariés de votre entreprise pour chiffrer votre simulation.' : 'D’après vos réponses, vous proposez déjà les cinq offres que nous simulons : complémentaire santé, prévoyance, titres-restaurant, épargne salariale et retraite collective. Votre expert Banque des RH peut vous aider à les optimiser.') + '</p>' + chips);
    return nbsp(tete
      + '<p class="c31-lp">D’après vos réponses au Label RH, pour ' + sal + ', avec les valeurs standard' + (nc.unSeul ? ' (vous proposez l’une des deux garanties : nous supposons la complémentaire santé en place, car elle est obligatoire, et simulons la prévoyance)' : '') + ' :</p>' + chips
      + '<div class="c31-tiles"><div class="c31-tile f" aria-live="polite"><span class="l">Estimation du gain fiscal annuel<span class="c31-sous">(par rapport à une augmentation de salaire du même montant)</span></span>'
      + '<span class="v" id="c31-label-gain">' + new Intl.NumberFormat('fr-FR').format(r.total) + ' € / an</span>'
      + '<span class="u">Pour l’entreprise — ' + n + ' salarié' + (n > 1 ? 's' : '') + ' × ' + nb + ' offre' + (nb > 1 ? 's' : '') + ' non couverte' + (nb > 1 ? 's' : '') + ', valeurs standard : ce qu’une augmentation de salaire apportant le même net coûterait en plus.</span></div>'
      + '<div class="c31-tile s"><span class="l">Gain de pouvoir d’achat par salarié</span><span class="v" id="c31-label-sal">' + new Intl.NumberFormat('fr-FR').format(r.parSalarie) + ' € / salarié / an</span>'
      + '<span class="u">Valeur nette pour chaque salarié des ' + nb + ' offre' + (nb > 1 ? 's' : '') + ' que vous ne proposez pas encore.</span></div></div>')
      + '<div class="c31-explic" id="c31-label-explic">' + explicationHTML(r, 'L’assistant IA (« Besoin d’aide ? », en bas à droite) peut vous détailler ce calcul, dispositif par dispositif.') + '</div>'
      + '<details class="gdet" id="c31-label-detail">' + detailHTML(r, { col: 'Chez vous', quoi: 'non couvert', val: function (o) { return o.actif ? 'À mettre en place' : 'En place'; },
        intro: 'Une offre est simulée quand vous ne la proposez pas encore, d’après vos réponses au Label RH ; « Protéger » comprend la santé et la prévoyance.' }) + '</details>';
  }
  function rendreLabel() {
    var box = $('avantages-fiscaux'); if (!box) return;
    var sec = $('c31-label-sim');
    if (!sec) {
      sec = D.createElement('div'); sec.id = 'c31-label-sim';
      var lien = null; for (var i = 0; i < box.children.length; i++) if (box.children[i].tagName === 'A') { lien = box.children[i]; break; }
      if (lien) box.insertBefore(sec, lien); else box.appendChild(sec);
    }
    var hl = box.querySelector ? box.querySelector('.fisc-hl') : null; if (hl) hl.style.display = 'none';   /* montants d'exemple fixes du socle remplacés par la simulation */
    if (typeof state !== 'object' || !state || !state.resultsUnlocked) { sec.hidden = true; sec.innerHTML = ''; return; }
    var det = $('c31-label-detail'), open = !!(det && det.open);
    sec.hidden = false; sec.innerHTML = sectionLabelHTML(simLabel());
    det = $('c31-label-detail'); if (det && open) det.open = true;
  }
  /* données transmises à l'assistant IA depuis le Label RH */
  function donneesLabel() {
    if (typeof state !== 'object' || !state || !state.resultsUnlocked) return null;
    var L = simLabel(), r = L.r; if (!(r.total > 0)) return null;
    var di = donneesIA(r);
    return { source: 'simulation du Label RH sur les offres que l’entreprise ne propose pas encore, valeurs standard', nombre_de_salaries: L.n,
      offres_simulees: L.nc.simulees.map(function (k) { return QL[k]; }), offres_deja_en_place: L.nc.enPlace.map(function (k) { return QL[k]; }),
      gain_fiscal_annuel: r.total, gain_pouvoir_achat_par_salarie: r.parSalarie, regle_de_calcul: REGLE, gain_fiscal_explication: di.gain_fiscal_explication, detail_simulation: di.detail_simulation };
  }
  function installerLabel() {
    if (W.__BRH_SIM46_OK || typeof W.renderResults !== 'function' || !$('avantages-fiscaux') || typeof state !== 'object') return;
    W.__BRH_SIM46_OK = true;
    var rr = W.renderResults; W.renderResults = function () { var x = rr.apply(this, arguments); try { rendreLabel(); } catch (e) {} return x; };
    try { rendreLabel(); } catch (e) {}
    if (!brancherIA()) { var t = 0, iv = setInterval(function () { if (brancherIA() || ++t > 120) clearInterval(iv); }, 250); }
  }

  function installer() {
    if (LABEL) return installerLabel();
    if (W.__BRH_SIM46_OK || typeof calculateFiscalGain !== 'function' || typeof updateGain !== 'function' || typeof state !== 'object') return;
    W.__BRH_SIM46_OK = true;
    W.calculateFiscalGain = function (nb, pr) { return simuler(nb, pr); };
    W.renderGainDetail = detail;
    var u = W.updateGain; W.updateGain = function () { var r = u.apply(this, arguments); majPaves(); return r; };
    if (typeof W.saveProfile === 'function') {
      var sp = W.saveProfile; W.saveProfile = function () { var r = sp.apply(this, arguments);
        try { var p = JSON.parse(sessionStorage.getItem('brhProfil') || '{}'); if (p && p.gains) { p.gains.parSalarie = simuler(state.effectif, state.priorities).parSalarie; sessionStorage.setItem('brhProfil', JSON.stringify(p)); } } catch (e) {}
        return r; };
    }
    libelles();
    try { W.updateGain(); if (typeof W.saveProfile === 'function') W.saveProfile(); } catch (e) {}
    if (!brancherIA()) { var t = 0, iv = setInterval(function () { if (brancherIA() || ++t > 120) clearInterval(iv); }, 250); }
  }
  W.BRH_SIM46.nonCouvertes = nonCouvertes; W.BRH_SIM46.donneesLabel = donneesLabel; W.BRH_SIM46.graphique = graphique;
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', installer); else installer();
  W.addEventListener && W.addEventListener('load', installer);
})();
