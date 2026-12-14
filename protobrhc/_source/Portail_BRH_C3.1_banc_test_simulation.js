/* Banc de test C 3.1 « simulation V4.6 » (version _test uniquement, avec le faux serveur de faire_tests_en_ligne.py).
   Parcours réel dans le diagnostic du site A : 20 salariés, « Partager » 4, « Retraite » 3, e-mail + accord, puis
   vérifie les pavés, le détail par dispositif, la demande transmise, l'assistant IA (réponse de repli) et Mon dossier BRH.
   À coller avant la dernière balise de fin de script du shell (faire_tests_en_ligne.py le fait). */
(function(){
  const R=[], errs=[]; let fini=false;
  const box=document.createElement('div');
  box.style.cssText='position:fixed;z-index:99;left:8px;right:8px;top:8px;max-height:94vh;overflow:auto;background:#fff;border:3px solid #065145;border-radius:10px;padding:8px 12px;font:12px/1.35 system-ui;color:#233029;box-shadow:0 10px 30px rgba(0,0,0,.3)';
  document.body.appendChild(box);
  function ok(nom,c,det){ R.push([nom,!!c,det||'']); peindre(); }
  function peindre(){ const ko=R.filter(r=>!r[1]);
    box.innerHTML='<b>Banc C 3.1 « simulation V4.6 » : '+R.length+' contrôles, '+(R.length-ko.length)+' OK, '+ko.length+' KO'+(fini?' — terminé':' — en cours…')+'</b> · Erreurs JS : '+(errs.length?'<span style="color:#b00020">'+errs.slice(0,4).join(' | ')+'</span>':'aucune')+
    (ko.length?'<ol style="margin:4px 0 0 18px;padding:0">'+ko.map(r=>'<li style="color:#b00020">KO '+r[0]+(r[2]?' <i>('+r[2]+')</i>':'')+'</li>').join('')+'</ol>':''); }
  const wait=ms=>new Promise(r=>setTimeout(r,ms));
  const fr=document.getElementById('app');
  function charge(){ return new Promise(res=>{ const f=()=>{ fr.removeEventListener('load',f); try{ fr.contentWindow.addEventListener('error',e=>errs.push(e.message)); }catch(e){} setTimeout(res,1900); }; fr.addEventListener('load',f); }); }
  function ouvrirP(h){ const p=charge(); if(location.hash==='#/'+h) load(); else location.hash='#/'+h; return p; }
  const Wn=()=>fr.contentWindow, Dc=()=>fr.contentWindow.document, $=id=>Dc().getElementById(id), q=s=>Dc().querySelector(s);
  const C=tr=>tr?[...tr.cells].map(c=>T(c)).join(' '):'';
  const T=el=>((el&&el.textContent)||'').replace(/[\u00a0\u202f]/g,' ').replace(/\s+/g,' ').trim();
  function js(code){ Wn().__err=''; const s=Dc().createElement('script'); s.text='try{'+code+'}catch(e){window.__err=String(e);}'; Dc().body.appendChild(s); }
  async function remise(){ const c=window.confirm; window.confirm=()=>true; document.getElementById('reset').click(); window.confirm=c; await charge(); }
  const LOG=()=>window.__fauxServeur||[];
  (async()=>{
    try{
      await remise();
      await ouvrirP('A/diagnostic.html');
      ok('Couche C 3.1 chargée dans le diagnostic (BRH_SIM46 3.1)', Wn().BRH_SIM46 && Wn().BRH_SIM46.version==='3.1');
      ok('Titre du pavé : « … (par rapport à une augmentation de salaire du même montant) »', T(q('.gain-fisc .g-lab'))==='Estimation du gain fiscal annuel(par rapport à une augmentation de salaire du même montant)', T(q('.gain-fisc .g-lab')));
      ok('Résultats masqués avant l’e-mail', /XXX/.test(T($('gain-value'))));
      js("document.getElementById('effectif').value='20';onEffectif();document.getElementById('secteur').value='Commerce';onSecteur();document.getElementById('departement').value='37';onDepartement();"
        +"[['partageValeur',4],['retraite',3]].forEach(function(p){ var s=document.getElementById('s-'+p[0]); if(s){ s.value=p[1]; onPriority(p[0],p[1]); } });"
        +"document.getElementById('gate-email').value='test.sim@exemple.fr'; var c=document.getElementById('lmGateOk')||document.querySelector('#results-gate input[type=checkbox]'); if(c) c.checked=true; unlockResults();"); await wait(1500);
      ok('Gain fiscal : 10 602 € / an', T($('gain-value'))==='10 602 € / an', T($('gain-value'))+' '+Wn().__err);
      ok('Sous-titre : 20 salariés × 2 dispositifs, augmentation au même net', /20 salariés × 2 dispositifs prioritaires/.test(T($('gain-sub'))) && /augmentation de salaire apportant le même net/.test(T($('gain-sub'))), T($('gain-sub')));
      ok('Pouvoir d’achat : 632 € / salarié / an', T($('gain2-value'))==='632 € / salarié / an', T($('gain2-value')));
      const ex=T($('c31-explic'));
      ok('Encadré « Comment lire votre gain fiscal ? » sous les pavés, avec la définition', !!$('c31-explic') && $('c31-explic').parentNode===$('gains') && !$('c31-explic').hidden && /^Comment lire votre gain fiscal \?\s?Le « gain fiscal » est ce qu’une augmentation de salaire apportant le même net coûterait en plus à l’entreprise, pour tous les salariés\./.test(ex), ex.slice(0,160));
      ok('Encadré : « Si vous deviez augmenter vos 20 salariés de 632 € net… 24 881 €… dont 7 359 € de charges patronales »', ex.indexOf('Si vous deviez augmenter vos 20 salariés de 632 € net chacun par an, cela vous coûterait 24 881 € par an, dont 7 359 € de charges patronales.')>0, ex.slice(150,420));
      ok('Encadré : par salarié 1 244 € = 876 € brut + 368 € de charges patronales ; total 24 881 € − 14 279 € = 10 602 €', ex.indexOf('632 € net coûtent 1 244 € à l’entreprise, soit 876 € de salaire brut et 368 € de charges patronales')>0 && ex.indexOf('24 881 € (augmentation) − 14 279 € (dispositifs) = 10 602 € de gain fiscal par an')>0);
      ok('Encadré : sur une ligne pleine largeur sous les deux pavés', $('c31-explic').getBoundingClientRect().top >= q('.gain-fisc').getBoundingClientRect().bottom - 1 && $('c31-explic').getBoundingClientRect().width >= $('gains').getBoundingClientRect().width - 2);
      const det=$('gains-detail'), dt=T(det);
      ok('Détail par dispositif affiché sous les pavés', !!det && !!(det.compareDocumentPosition($('gains')) & 2) && Wn().getComputedStyle(det).display!=='none');
      ok('Détail : 5 offres, épargne et retraite chiffrées, les 3 autres grisées', Dc().querySelectorAll('#gains-detail tr[data-offre]').length===5 && Dc().querySelectorAll('#gains-detail tr.off[data-offre]').length===3);
      ok('Détail : montants épargne (514 / 452 / 889 / 375 / 7 493) et retraite (200 / 181 / 355 / 155 / 3 109)', /4 \/ 4 514 € 452 € 889 € 375 € 7 493 €$/.test(C(q('#gains-detail tr[data-offre="epargne"]'))) && /3 \/ 4 200 € 181 € 355 € 155 € 3 109 €$/.test(C(q('#gains-detail tr[data-offre="retraite"]'))), C(q('#gains-detail tr[data-offre="epargne"]')));
      ok('Détail : total = 10 602 €', /714 € 632 € 1 244 € 530 € 10 602 €$/.test(C(q('#gains-detail tr.c31-tot'))), C(q('#gains-detail tr.c31-tot')));
      ok('Détail : hypothèses (1 € net = 1,97 €) et mention indicative', /1 € net coûte 1,97 €/.test(dt) && /Estimation indicative et non contractuelle/.test(dt));
      det.open=true; await wait(300);
      ok('Détail : tableau lisible (défilement horizontal si l’écran est étroit)', Wn().getComputedStyle(q('#gains-detail .c31-sc')).overflowX==='auto');
      const la=LOG().filter(x=>/lead\.php/.test(x.url)), b=la.length?JSON.stringify(la[la.length-1].body):'';
      ok('Demande transmise (lead.php) avec le nouveau gain (10 602)', la.length>=1 && /10602/.test(b), b.slice(0,200));
      ok('Demande : plus aucun ancien forfait (24 000 / 12 000)', !/24000|12000/.test(b));
      js("state.priorities.pouvoirAchat=3; var s=document.getElementById('s-pouvoirAchat'); if(s){ s.value=3; onPriority('pouvoirAchat',3); }"); await wait(500);
      ok('Priorité changée : montants recalculés en direct (pouvoir d’achat ajouté)', T($('gain-value'))!=='10 602 € / an' && /× 3 dispositifs/.test(T($('gain-sub'))) && !q('#gains-detail tr.off[data-offre="achat"]'), T($('gain-value')));
      js("state.priorities.pouvoirAchat=1; var s=document.getElementById('s-pouvoirAchat'); if(s){ s.value=1; onPriority('pouvoirAchat',1); }"); await wait(500);
      /* assistant IA : ia.php refusé par le faux serveur → réponse de repli avec les montants du portail */
      const chip=[...Dc().querySelectorAll('button')].find(x=>/Expliquez-moi mon estimation/.test(x.textContent));
      ok('Assistant IA : bouton « Expliquez-moi mon estimation » présent', !!chip);
      let ib=''; const f0=Wn().fetch; Wn().fetch=function(u,o){ try{ if(/ia\.php/.test(String(u)) && o && typeof o.body==='string') ib=decodeURIComponent(escape(Wn().atob(o.body))); }catch(e){} return f0.apply(this,arguments); };   /* corps de ia.php : JSON en base64 */
      if(chip){ chip.click(); await wait(3500); }
      Wn().fetch=f0;
      ok('Assistant IA : montants envoyés = écran (632 € par salarié, règle V4.6, détail)', /"gain_pouvoir_achat_par_salarie":632/.test(ib) && /valeurs standard/.test(ib) && /detail_simulation/.test(ib) && !/600 € par salarié/.test(ib), ib.slice(0,240));
      ok('Assistant IA : explication du gain fiscal envoyée (définition, exemple, charges patronales 368 € / 7 359 €, hypothèses)', /"gain_fiscal_explication"/.test(ib) && /"charges_patronales":368/.test(ib) && /"charges_patronales":7359/.test(ib) && /"salaire_brut_moyen":30000/.test(ib) && /Si vous deviez augmenter vos 20 salariés/.test(ib), ib.length);
      ok('Assistant IA : contexte sous la limite d’ia.php (12 000 caractères)', ib.length>0 && ib.length<12000, ib.length);
      const rep=T(Dc().body);
      ok('Assistant IA (repli, sans Mistral) : définition, exemple et calcul détaillés', /Le « gain fiscal » est ce qu’une augmentation de salaire apportant le même net coûterait en plus/.test(rep) && /dont 368 € de charges patronales/.test(rep) && /24 881 € − 14 279 € = 10 602 € de gain fiscal par an/.test(rep));
      ok('Assistant IA (repli) : une ligne par dispositif', /Partager la valeur — épargne salariale : 514 € par salarié pour 452 € net, au lieu de 889 € par une augmentation, soit 7 493 € de gain par an/.test(rep) && /Préparer la retraite — PER COL : 200 € par salarié/.test(rep));
      await ouvrirP('A/mon-dossier.html');
      const t=T($('dossier'));
      ok('Mon dossier BRH : 10 602 € par an et 632 € par salarié', /10 602 €/.test(t) && /632 €/.test(t), t.slice(0,220));
      /* Label RH : simulation à la fin du calcul, sur les offres non couvertes */
      await ouvrirP('B/label-brh.html');
      ok('Label RH : couche C 3.1 chargée (page label-brh.html)', Wn().BRH_SIM46 && Wn().BRH_SIM46.page==='label-brh.html');
      ok('Label RH : rien avant le calcul', !$('c31-label-sim') || $('c31-label-sim').hidden);
      const n0=LOG().filter(x=>/lead\.php/.test(x.url)).length;
      js("state.answers={secteur:'Commerce',effectif:20,q1:1,q2:0,q3:1,q4:0,q5:0,q6:2,q7:0,q8:1}; state.step=QUESTIONS.length-1; renderSteps(); qzNext();"
        +"document.getElementById('gate-prenom').value='Test'; document.getElementById('gate-nom').value='Simulation'; document.getElementById('gate-email').value='test.label@exemple.fr'; document.getElementById('gate-poste').value='Dirigeant'; document.getElementById('gate-consent').checked=true; unlockResults();"); await wait(1500);
      const sl=$('c31-label-sim'), st=T(sl);
      ok('Label RH : section affichée dans « Vos avantages fiscaux et sociaux »', !!sl && !sl.hidden && sl.parentNode===$('avantages-fiscaux') && Wn().getComputedStyle(sl).display!=='none', Wn().__err);
      ok('Label RH : montants d’exemple fixes (5 050 €…) masqués', Wn().getComputedStyle(q('#avantages-fiscaux .fisc-hl')).display==='none' && q('#avantages-fiscaux .fisc-hl').getClientRects().length===0);
      ok('Label RH : offres non couvertes = prévoyance, épargne salariale, retraite', /Prévoyance/.test(T(q('#c31-label-sim .c31-chips'))) && q('#c31-label-sim .c31-chips [data-offre="epargne"]') && q('#c31-label-sim .c31-chips [data-offre="retraite"]') && !q('#c31-label-sim .c31-chips [data-offre="sante"]') && /Déjà en place : Titres-restaurant/.test(st));
      ok('Label RH : gain fiscal 13 949 € / an et 849 € / salarié / an', T($('c31-label-gain'))==='13 949 € / an' && T($('c31-label-sal'))==='849 € / salarié / an', T($('c31-label-gain'))+' / '+T($('c31-label-sal')));
      ok('Label RH : encadré et graphique (même net de 849 €, gain 698 € par salarié)', /Comment lire votre gain fiscal \?/.test(st) && !!q('#c31-label-sim .c31-graph') && /Pour le même net de 849 € par salarié et par an/.test(st) && /gain fiscal : 698 € par salarié et par an/.test(st));
      const gb=q('#c31-label-sim [data-barre="augmentation"] .c31-bar'), gd=q('#c31-label-sim [data-barre="dispositifs"] .c31-bar');
      ok('Label RH : les deux barres ont la même longueur (même échelle)', gb && gd && Math.abs(gb.getBoundingClientRect().width-gd.getBoundingClientRect().width)<1 && Math.abs([...gd.children].reduce((a,x)=>a+x.getBoundingClientRect().width,0)-gd.getBoundingClientRect().width)<3);
      ok('Label RH : détail par dispositif (3 « À mettre en place »)', [...Dc().querySelectorAll('#c31-label-detail td')].filter(x=>T(x)==='À mettre en place').length===3);
      ok('Label RH : demande « label_resultats » toujours transmise', LOG().filter(x=>/lead\.php/.test(x.url)).length>n0);
      let ibl=''; const f1=Wn().fetch; Wn().fetch=function(u,o){ try{ if(/ia\.php/.test(String(u)) && o && typeof o.body==='string') ibl=decodeURIComponent(escape(Wn().atob(o.body))); }catch(e){} return f1.apply(this,arguments); };
      if($('jflLaunch')) { $('jflLaunch').click(); await wait(300); }
      if($('julia-q')) { $('julia-q').value='Que représente mon gain fiscal ?'; const bt=q('#julia-f button[type="submit"]'); if(bt) bt.click(); await wait(2600); }
      Wn().fetch=f1;
      ok('Label RH : la question à l’assistant IA transmet la simulation (offres simulées, gain, explication)', /"simulation_du_portail"/.test(ibl) && /"gain_fiscal_annuel":13949/.test(ibl) && /"offres_simulees":\["Prévoyance","Épargne salariale","Retraite collective \(PER\)"\]/.test(ibl) && /"gain_fiscal_explication"/.test(ibl), ibl.slice(0,200));
      ok('Label RH : contexte sous la limite d’ia.php', ibl.length>0 && ibl.length<12000, ibl.length);
      const rj=[...Dc().querySelectorAll('#jfl .julia-rep')].map(T).find(x=>/Que représente mon gain fiscal/.test(x))||'';
      ok('Label RH (sans Mistral) : réponse de repli sur le gain fiscal (définition, offres simulées, exemple, 13 949 €)', /Le « gain fiscal » est ce qu’une augmentation de salaire apportant le même net coûterait en plus/.test(rj) && /offres que vous ne proposez pas encore : Prévoyance, Épargne salariale, Retraite collective \(PER\)/.test(rj) && /Votre gain fiscal : 13 949 € par an/.test(rj), rj.slice(0,200));
      ok('Aucune erreur JavaScript', errs.length===0, errs.join(' | '));
    }catch(e){ ok('Banc interrompu', false, String(e)); }
    fini=true; peindre();
  })();
})();
