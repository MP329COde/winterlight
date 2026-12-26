// Actions de l'atelier 3D sur les fichiers : créer, importer, variantes, suppression, Blender.
import { openDialog } from './shell.js';
import { el } from './fields.js';
import { t } from '../i18n.js';
import { uniqueId } from '../scene-data.js';
import { validateRecipe } from '../model-parts.js';
import { PALETTES, TEMPLATES, recipeFromTemplate, recolorRecipe } from '../model-templates.js';
import { recipeToGlb } from '../model-glb.js';

export const stem = name => name.replace(/\.(glb|gltf|json)$/i, '');

export function createModelActions({ api, ui, state, editor }) {
  const taken = () => state.items.map(item => stem(item.id));
  const ask = options => openDialog(ui, options);
  const run = async (message, task) => {
    try {
      editor.status(message);
      await task();
    } catch (error) { editor.status(`${error.message}${error.details ? ` — ${error.details.join(' ; ')}` : ''}`, 'error'); }
  };

  return {
    async create() {
      const answer = await ask({ title: t('Nouvel objet 3D'), confirm: t('Créer'), fields: [
        { name: 'label', label: t('Nom'), value: t('Mon objet') },
        { name: 'template', label: t('Point de départ'), value: 'blank', options: Object.entries(TEMPLATES).map(([id, item]) => [id, t(item.label)]) }
      ] });
      if (!answer || !(await editor.confirmDiscard())) return;
      const label = answer.label.trim() || t('Mon objet');
      editor.draft(recipeFromTemplate(answer.template, uniqueId(label, taken()), label));
    },

    async duplicate() {
      if (!state.work) return;
      const copy = structuredClone(state.work);
      copy.name = { fr: `${copy.name.fr} (copie)`.slice(0, 80) };
      copy.id = uniqueId(`${copy.id}-copie`, taken());
      if (await editor.confirmDiscard()) editor.draft(copy);
    },

    async variant() {
      if (!state.work) return;
      const key = ui.palette.value;
      const copy = recolorRecipe(state.work, key);
      copy.id = uniqueId(`${state.work.id}-${key}`, taken());
      copy.name = { fr: `${state.work.name.fr} (${t(PALETTES[key].label)})`.slice(0, 80) };
      if (await editor.confirmDiscard()) editor.draft(copy);
    },

    // .glb / .gltf : modèle importé ; .json : recette (copiée sous un identifiant libre).
    async importFiles(files) {
      await run(t('Import en cours…'), async () => {
        let last = null;
        for (const file of files) {
          if (/\.json$/i.test(file.name)) {
            const raw = JSON.parse(await file.text());
            const recipe = validateRecipe({ ...raw, id: uniqueId(raw.id ?? stem(file.name), taken()) });
            await api.createRecipe(recipe);
            last = { id: recipe.id, kind: 'recipe' };
          } else {
            const name = `${uniqueId(stem(file.name), taken())}${file.name.slice(file.name.lastIndexOf('.')).toLowerCase()}`;
            const model = await api.uploadModel(new File([file], name));
            last = { id: model.name, kind: 'model' };
          }
          await editor.reload();
        }
        if (last) { await editor.open(last.id); editor.emit('create', last.id); editor.status(t('Import terminé.'), 'success'); }
      });
    },

    async remove() {
      const item = editor.current();
      if (!item) return;
      if (item.draft) { state.work = null; await editor.open(null); return; }
      const ok = await ask({ title: t('Supprimer cet objet ?'), text: t('Le fichier sera supprimé de content/.'), confirm: t('Supprimer'), danger: true });
      if (!ok) return;
      await run(t('Suppression…'), async () => {
        await api.deleteModel(item.kind === 'recipe' ? `${item.id}.glb` : item.id);
        state.work = null;
        await editor.reload(); await editor.open(null); editor.emit('delete', item.id);
        editor.status(t('Supprimé.'), 'success');
      });
    },

    download() {
      const item = editor.current();
      if (!item) return;
      const link = el('a', item.kind === 'recipe'
        ? { href: URL.createObjectURL(new Blob([recipeToGlb(state.work)], { type: 'model/gltf-binary' })), download: `${state.work.id}.glb` }
        : { href: `/content/models/${item.id}`, download: item.id });
      ui.element.append(link); link.click(); link.remove();
      if (link.href.startsWith('blob:')) setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    },

    async place() {
      const item = editor.current();
      if (!item || (editor.dirty() && !(await editor.save()))) return;
      const name = item.kind === 'recipe' ? `${state.work.id}.glb` : item.id;
      editor.emit('place', name, { model: { name, path: `content/models/${name}` } });
    },

    askAi() {
      const text = state.work
        ? t('Améliore l’objet 3D « {id} » : lis-le avec get_model, modifie-le avec build_model (id={id}) puis vérifie avec preview_model. Je voudrais : ', { id: state.work.id })
        : t('Crée un objet 3D avec build_model puis vérifie-le avec preview_model. Je voudrais : ');
      window.dispatchEvent(new CustomEvent('winterlight:ask-ai', { detail: { text } }));
    },

    async blenderOpen() {
      const item = editor.current();
      if (!item || (editor.dirty() && !(await editor.save()))) return;
      await run(t('Ouverture dans Blender…'), async () => {
        const result = await api.blenderOpen(item.kind === 'recipe' ? `content/models/${state.work.id}.glb` : `content/models/${item.id}`);
        editor.status(result.launched ? t('Blender démarre avec le modèle.') : t('Modèle envoyé dans Blender.'), 'success');
      });
    },

    async blenderBuild() {
      if (!state.work) return;
      await run(t('Construction avec Blender…'), async () => {
        await api.blenderBuild(state.work);
        state.saved = JSON.stringify(state.work);
        await editor.reload(); editor.refresh(); editor.emit('save', state.work.id);
        editor.status(t('Modèle construit par Blender et enregistré. Un nouvel enregistrement ici reprend le maillage interne.'), 'success');
      });
    },

    async blenderPull() {
      const answer = await ask({ title: t('Récupérer la sélection de Blender'), confirm: t('Récupérer'), fields: [{ name: 'name', label: t('Nom'), value: t('depuis-blender') }] });
      if (!answer || !(await editor.confirmDiscard())) return;
      await run(t('Récupération…'), async () => {
        const { model, objects } = await api.blenderPull(uniqueId(answer.name, []));
        await editor.reload(); await editor.open(model.name); editor.emit('create', model.name);
        editor.status(t('{count} objet(s) reçus de Blender.', { count: objects }), 'success');
      });
    },

    async blenderInstall() {
      const ok = await ask({ title: t('Installer l’extension Blender ?'), confirm: t('Installer'),
        text: t('L’extension « Winterlight Bridge » sera ajoutée et activée dans vos préférences Blender. Redémarrez ensuite Blender s’il est ouvert.') });
      if (!ok) return;
      await run(t('Installation de l’extension…'), async () => {
        await api.blenderInstall();
        editor.status(t('Extension installée. Ouvrez Blender pour activer la liaison.'), 'success');
        await editor.blenderStatus();
      });
    }
  };
}
