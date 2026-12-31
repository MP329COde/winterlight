import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const dir = path.dirname(fileURLToPath(import.meta.url));
const themes = {
  midnight: { canvas:'#071713', window:'#0b211c', panel:'#102b24', card:'#16372e', raised:'#1d4438', selected:'#244f40', border:'#29483d', strong:'#45675a', text:'#f4f3ea', secondary:'#c2cec5', muted:'#a2b5ab', gold:'#d9b66e', cool:'#8dbcc5', input:'#071713' },
  snowlight: { canvas:'#f3f4ef', window:'#fafaf6', panel:'#fff', card:'#f0f2ec', raised:'#e6eae2', selected:'#dce8df', border:'#d8ded6', strong:'#aebbb0', text:'#17251f', secondary:'#43564b', muted:'#586a5f', gold:'#87652c', cool:'#39727d', input:'#fff' }
};
const esc = s => String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const rect = (x,y,w,h,fill,rx=0,stroke='none') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" stroke="${stroke}"/>`;
const text = (x,y,s,size=14,fill='var(--text)',weight=400,anchor='start') => `<text x="${x}" y="${y}" font-family="Inter,Arial,sans-serif" font-size="${size}" fill="${fill}" font-weight="${weight}" text-anchor="${anchor}">${esc(s)}</text>`;
function svgStart(c,title,mode='ÉDITEUR · MAQUETTE') { return `<svg xmlns="http://www.w3.org/2000/svg" width="1440" height="960" viewBox="0 0 1440 960"><defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="#1c3640"/><stop offset=".68" stop-color="#bfd0d0"/><stop offset="1" stop-color="#ecf1ed"/></linearGradient><linearGradient id="warm" x2="0" y2="1"><stop stop-color="#263e44"/><stop offset="1" stop-color="#101d1c"/></linearGradient><linearGradient id="material" x2="1" y2="1"><stop stop-color="#8d673b"/><stop offset=".48" stop-color="#58452d"/><stop offset="1" stop-color="#a57b43"/></linearGradient></defs><rect width="1440" height="960" fill="${c.canvas}"/><title>${esc(title)}</title>${text(28,38,'▲',24,c.gold,600)}${text(62,37,'Winterlight',22,c.text,600)}${text(230,36,mode,10,c.gold,600)}${text(1362,36,'MIDNIGHT PINE',10,c.muted,600,'end')}`; }
function editorTop(c,scene='Veillée au chalet'){return `${rect(0,54,1440,58,c.window)}${rect(0,111,1440,1,c.border)}${text(30,90,'↶',22,c.secondary)}${text(68,90,'↷',22,c.secondary)}${text(118,88,scene,14,c.text,600)}${text(1165,88,'Brouillon · non connecté',11,c.muted)}${rect(1260,68,124,32,c.gold,8)}${text(1322,89,'Enregistrer',12,c.canvas,600,'middle')}${rect(1394,68,30,32,c.panel,8,c.strong)}${text(1409,89,'⋯',18,c.text,600,'middle')}`;}
function rail(c,active='Ajouter'){const items=[['＋','Ajouter'],['◇','Objets'],['☼','Ambiance'],['▦','Ateliers'],['⚙','Options']];return `${rect(0,112,62,848,c.panel)}${items.map(([ico,label],i)=>{const y=129+i*66;return `${active===label?rect(6,y,50,54,c.selected,9,c.strong):''}${text(31,y+23,ico,19,c.gold,500,'middle')}${text(31,y+42,label,9,c.secondary,400,'middle')}`}).join('')}`;}
function scene(c,x=302,y=112,w=826,h=848,variant='tree'){let out=`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="url(#sky)"/>`;out+=`<circle cx="${x+w*.82}" cy="${y+95}" r="26" fill="#e8ca8a"/>`;out+=`<path d="M${x} ${y+h*.58} L${x+w*.17} ${y+h*.39} L${x+w*.3} ${y+h*.52} L${x+w*.53} ${y+h*.34} L${x+w*.73} ${y+h*.55} L${x+w*.9} ${y+h*.42} L${x+w} ${y+h*.55} V${y+h} H${x}Z" fill="#526e67"/>`;out+=`<path d="M${x} ${y+h*.73} Q${x+w*.4} ${y+h*.66} ${x+w} ${y+h*.72} V${y+h} H${x}Z" fill="#eef3f1"/>`;
  const tree=(cx,base,scale=1,color='#16372e')=>`<path d="M${cx} ${base-205*scale} L${cx-54*scale} ${base-84*scale} H${cx-27*scale} L${cx-76*scale} ${base-10*scale} H${cx+75*scale} L${cx+26*scale} ${base-84*scale} H${cx+53*scale}Z" fill="${color}" stroke="#d8e6e2" stroke-width="3"/><rect x="${cx-8*scale}" y="${base-10*scale}" width="16" height="24" fill="#87652c"/>`;
  out+=tree(x+w*.34,y+h*.78,1);out+=tree(x+w*.72,y+h*.79,.72,'#244f40');
  out+=`<path d="M${x+w*.48} ${y+h*.73} v-74 l58-52 60 52 v74z" fill="#87652c"/><path d="M${x+w*.45} ${y+h*.66} l88-78 93 78" fill="#a84b50"/><rect x="${x+w*.555}" y="${y+h*.62}" width="35" height="91" fill="#0b211c"/>`;
  if(variant==='tree'||variant==='materials'||variant==='ai'){let pts=[[.33,.63],[.37,.68],[.31,.72],[.36,.74],[.3,.77],[.38,.8],[.34,.83]];for(let i=0;i<pts.length;i++)out+=`<circle cx="${x+w*pts[i][0]}" cy="${y+h*pts[i][1]}" r="6" fill="${['#d9b66e','#a84b50','#8dbcc5'][i%3]}" stroke="#f4f3ea" stroke-width="1"/>`;}
  return out;}
function btn(c,x,y,w,label,primary=false){return `${rect(x,y,w,34,primary?c.gold:c.card,8,primary?c.gold:c.strong)}${text(x+w/2,y+22,label,11,primary?c.canvas:c.text,600,'middle')}`;}
function panel(c,x,y,w,h,title){return `${rect(x,y,w,h,c.window,12,c.border)}${text(x+18,y+28,title,18,c.text,600)}`;}
function galleryScreen(c,{title,mode,screen='editor',panelMode='add',themeName}){
  let o=svgStart(c,title,mode);o+=`${text(1368,58,themeName,10,c.muted,600,'end')}`;
  if(screen==='home'){
    o+=`${rect(0,54,1440,906,c.canvas)}${text(84,123,'MES SCÈNES     CRÉER     BIBLIOTHÈQUE',12,c.secondary,600)}${text(84,198,'Votre hiver, à votre façon.',48,c.text,600)}${text(84,232,'Reprenez une création ou composez un nouvel univers.',16,c.secondary)}`;
    o+=`${rect(84,270,1272,386,c.panel,18,c.border)}<rect x="84" y="270" width="1272" height="386" rx="18" fill="url(#sky)"/><circle cx="1190" cy="335" r="32" fill="#e8ca8a"/><path d="M84 500l200-190 165 150 220-220 240 208 145-150 302 194v156H84z" fill="#45675a"/><path d="M84 562q500-66 1272-20v114H84z" fill="#f2f5f2"/>${text(120,331,'Un petit refuge,',29,'#f4f3ea',600)}${text(120,367,'une grande histoire.',29,'#f4f3ea',600)}<path d="M1000 565l72-190 72 190z" fill="#16372e" stroke="#eef6f8" stroke-width="4"/><path d="M1110 565l90-237 90 237z" fill="#0b211c" stroke="#eef6f8" stroke-width="4"/>`;
    o+=`${panel(c,84,684,1272,190,'Reprendre ma scène')}${text(112,750,'Veillée au chalet',18,c.text,600)}${text(112,775,'Dernière modification · Aujourd’hui',12,c.muted)}${btn(c,1165,724,150,'Continuer',true)}${rect(110,802,190,42,c.card,8,c.border)}${text(205,828,'Créer une scène',12,c.text,600,'middle')}${rect(312,802,190,42,c.card,8,c.border)}${text(407,828,'Ouvrir l’éditeur',12,c.text,600,'middle')}`;
    return o+'</svg>';
  }
  o+=editorTop(c);o+=rail(c,panelMode==='objects'?'Objets':panelMode==='ambiance'?'Ambiance':'Ajouter');
  o+=scene(c,62,112,1066,848,panelMode==='materials'?'materials':panelMode==='ai'?'ai':'tree');
  o+=`${rect(82,126,180,34,'#0b211ce8',8,'#ffffff3d')}${text(96,148,'◉  Vue · sélectionner un objet',10,'#f4f3ea',500)}`;
  if(panelMode==='add'||panelMode==='objects'||panelMode==='ambiance'){
    o+=panel(c,62,112,240,848,panelMode==='objects'?'Objets de la scène':panelMode==='ambiance'?'Ambiance':'Ajouter');
    if(panelMode==='add'){
      o+=`${rect(80,161,204,36,c.input,8,c.strong)}${text(94,184,'⌕  Rechercher un objet…',11,c.muted)}${text(82,222,'ESSENTIELS',10,c.gold,600)}`;
      const tiles=[['♠','Sapin'],['⌂','Maison'],['✧','Lumière'],['□','Cadeau'],['〰','Guirlande'],['▧','Meuble']];
      tiles.forEach(([ico,label],i)=>{const x=80+(i%2)*104,y=240+Math.floor(i/2)*94;o+=`${rect(x,y,94,82,i===0?c.selected:c.panel,9,i===0?c.gold:c.border)}${text(x+47,y+35,ico,25,c.gold,500,'middle')}${text(x+47,y+63,label,11,c.text,500,'middle')}`});
      o+=`${text(82,553,'CATÉGORIES',10,c.gold,600)}${text(82,582,'Arbres · Décorations · Maison',11,c.secondary)}${text(82,603,'Extérieur · Mes fichiers',11,c.secondary)}`;
    }else if(panelMode==='objects'){
      o+=`${text(82,158,'MES OBJETS · 4',10,c.gold,600)}`;
      [['♠','Sapin enneigé','Objet · sélectionné'],['〰','Guirlande du sapin','Liée au sapin'],['✧','Lumière libre','Éclairage']].forEach(([ico,label,sub],i)=>{const y=180+i*57;o+=`${rect(78,y,208,48,i===0?c.selected:c.panel,8,i===0?c.gold:c.border)}${text(94,y+24,ico,16,c.gold,500)}${text(120,y+20,label,10,c.text,600)}${text(120,y+36,sub,8,c.muted)}${text(270,y+27,'⋯',14,c.muted,500,'middle')}`});
      o+=`${rect(78,366,208,42,c.panel,8,c.border)}${text(94,392,'▸  Décor d’origine · 137 pièces',10,c.secondary,600)}${text(82,450,'La scène reste lisible.',11,c.muted)}`;
    } else {
      o+=`${text(82,160,'RÉGLAGES DE SCÈNE',10,c.gold,600)}`;
      [['Ciel','Heure bleue'],['Neige','Modérée'],['Brume','Légère'],['Lumière','Chaleureuse'],['Guirlandes','Multicolore']].forEach(([a,b],i)=>{const y=180+i*66;o+=`${text(82,y+16,a,11,c.text,600)}${rect(82,y+27,202,26,c.input,7,c.strong)}${text(94,y+45,b+'      ▾',10,c.secondary)}`});
    }
  }
  o+=`${panel(c,1128,112,312,848,panelMode==='objects'?'Inspecteur':'Sapin enneigé')}${text(1148,164,'Objet sélectionné · modifiable',10,c.muted)}${rect(1148,184,126,30,c.selected,7,c.strong)}${text(1211,204,'Réglages',10,c.text,600,'middle')}${text(1300,203,'Dans la scène',10,c.secondary)}`;
  if(panelMode==='materials'){
    o+=`${rect(1146,230,276,44,c.panel,8,c.border)}${text(1160,258,'Placement',12,c.text,600)}${text(1148,300,'Gauche / droite      Avant / arrière      Hauteur',9,c.muted)}`;
    o+=`${rect(1146,323,276,424,c.panel,10,c.border)}${text(1162,351,'Apparence · matière et texture',12,c.gold,600)}${text(1162,382,'Matière',10,c.secondary)}${rect(1162,394,244,34,c.input,7,c.strong)}${text(1175,416,'Bois peint                         ▾',11,c.text)}<rect x="1162" y="444" width="244" height="79" rx="8" fill="url(#material)"/><path d="M1180 448v70m29-70v70m29-70v70m29-70v70m29-70v70m29-70v70m29-70v70m29-70v70" stroke="#3f3020" stroke-width="3" opacity=".55"/>${text(1162,550,'Couleur',10,c.secondary)}`;
    ['#45675a','#87652c','#a84b50','#d9b66e','#8dbcc5'].forEach((col,i)=>o+=`<circle cx="1174" cy="576" r="11" fill="${col}" stroke="${i===0?c.gold:c.strong}" stroke-width="${i===0?3:1}"/><circle cx="1174" cy="576" r="14" fill="none" stroke="${i===0?c.gold:'none'}"/>`.replaceAll('cx="1174"','cx="'+(1174+i*36)+'"'));
    o+=`${text(1162,616,'Relief de texture',10,c.secondary)}${rect(1162,628,244,5,c.strong,3)}${rect(1162,628,144,5,c.gold,3)}<circle cx="1306" cy="630.5" r="7" fill="${c.gold}"/>${text(1406,617,'60 %',10,c.text,600,'end')}`;
    o+=`${rect(1146,766,276,48,c.panel,9,c.border)}${text(1162,795,'Détails de l’objet',11,c.text,600)}${rect(1146,824,276,48,c.panel,9,c.border)}${text(1162,853,'Animation et options avancées  ›',10,c.text,500)}`;
  } else {
    const groups=panelMode==='objects'?[['PLACEMENT','Position · orientation · taille'],['APPARENCE','Matière · couleur · texture'],['DÉTAILS','Neige · densité · style']]:[['PLACEMENT','Déplacer · tourner · redimensionner'],['APPARENCE','Bois peint · texture d’origine'],['DÉTAILS','Neige · densité · décorations']];
    groups.forEach(([h,v],i)=>{const y=235+i*124;o+=`${rect(1146,y,276,108,c.panel,10,c.border)}${text(1162,y+28,h,10,c.gold,600)}${text(1162,y+58,v,10,c.secondary)}${rect(1162,y+74,244,5,c.strong,3)}${rect(1162,y+74,137,5,c.gold,3)}`});
  }
  if(panelMode==='ai'){
    o+=`${rect(82,612,1026,318,c.window,14,c.strong)}${text(104,647,'✧  Assistant Winterlight',15,c.text,600)}${text(1082,647,'Scène jointe · Sapin enneigé',10,c.muted,500,'end')}${rect(103,668,594,44,c.card,9)}${text(120,695,'Je peux modifier l’objet sélectionné ou composer la scène entière.',11,c.text)}${rect(308,723,389,44,c.selected,9)}${text(326,750,'Rends ce sapin plus naturel et adoucis la lumière.',11,c.text)}${text(104,790,'Proposition prête · aucune modification appliquée',10,c.cool,500)}`;
    o+=`${rect(716,668,369,179,c.panel,9,c.border)}${text(733,693,'Aperçu de la proposition',11,c.text,600)}${rect(734,706,159,118,'url(#sky)',8,c.border)}${rect(910,706,159,118,'url(#sky)',8,c.border)}${text(745,725,'AVANT',8,'#f4f3ea',600)}${text(921,725,'APRÈS',8,'#f4f3ea',600)}<path d="M812 807l-37-74h74zM989 807l-32-66h64z" fill="#16372e"/>${btn(c,877,864,96,'Annuler')}${btn(c,984,864,84,'Garder',true)}`;
  }
  if(panelMode!=='ai')o+=`${rect(1146,884,276,44,c.panel,9,c.border)}${text(1162,911,'✧  Demander à l’assistant',10,c.text,600)}`;
  if(panelMode==='add')o+=`${rect(352,126,240,35,'#0b211ce8',8,'#ffffff3a')}${text(368,149,'Déplacer · tourner · taille',10,'#f4f3ea',500)}`;
  return o+'</svg>';
}

const images = [
  {file:'01-accueil-midnight.svg',title:'Accueil · Midnight Pine',mode:'APPLICATION · ACCUEIL',screen:'home',theme:'midnight'},
  {file:'02-ajouter-et-scene-midnight.svg',title:'Éditeur · ajouter et placer',mode:'ÉDITEUR · AJOUTER ET PLACER',screen:'editor',panel:'add',theme:'midnight'},
  {file:'03-inspecteur-matieres-midnight.svg',title:'Inspecteur · matière et texture',mode:'ÉDITEUR · PERSONNALISER',screen:'editor',panel:'materials',theme:'midnight'},
  {file:'04-hierarchie-midnight.svg',title:'Éditeur · hiérarchie des objets',mode:'ÉDITEUR · ORGANISER',screen:'editor',panel:'objects',theme:'midnight'},
  {file:'05-assistant-midnight.svg',title:'Assistant · aperçu avant et après',mode:'ÉDITEUR · ASSISTANT IA',screen:'editor',panel:'ai',theme:'midnight'},
  {file:'06-accueil-snowlight.svg',title:'Accueil · Snowlight',mode:'APPLICATION · ACCUEIL',screen:'home',theme:'snowlight'},
  {file:'07-inspecteur-snowlight.svg',title:'Inspecteur · Snowlight',mode:'ÉDITEUR · PERSONNALISER',screen:'editor',panel:'materials',theme:'snowlight'},
  {file:'08-assistant-snowlight.svg',title:'Assistant · Snowlight',mode:'ÉDITEUR · ASSISTANT IA',screen:'editor',panel:'ai',theme:'snowlight'}
];
await mkdir(path.join(dir,'images'),{recursive:true});
for (const item of images) {
  const c=themes[item.theme];
  const content=galleryScreen(c,{title:item.title,mode:item.mode,screen:item.screen,panelMode:item.panel,themeName:item.theme==='midnight'?'MIDNIGHT PINE':'SNOWLIGHT'});
  await writeFile(path.join(dir,'images',item.file),content);
}
console.log(`Generated ${images.length} SVG screen images.`);
