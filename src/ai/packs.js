// Paquets d'outils pour les clients MCP à petit contexte : --tools=decor,versions (ou WINTERLIGHT_TOOLS).
const BASE = ['get_scene', 'create_scene', 'open_scene', 'save_scene', 'get_catalog', 'screenshot', 'ask_user', 'check_scene'];

export const TOOL_PACKS = {
  decor: ['add_elements', 'update_elements', 'remove_elements', 'place_element', 'arrange_copies', 'scatter', 'compose_scene', 'garland', 'edit_element', 'find_asset', 'use_asset', 'place_free', 'set_color', 'fix_scene'],
  ambiance: ['set_weather', 'set_mood', 'set_scene_settings', 'set_camera', 'adjust_camera', 'frame_view', 'scene_budget'],
  objets: ['create_object', 'sculpt', 'build_model', 'get_model', 'preview_model', 'object_from_shapes', 'find_texture', 'use_texture', 'design_house'],
  photo: ['load_reference_photo', 'analyze', 'build_room', 'furnish', 'measure', 'survey', 'draw', 'build', 'review_stage', 'compare', 'compare_elements', 'zoom', 'match_camera', 'cut_zone', 'optimize_scene'],
  versions: ['save_version', 'list_versions', 'restore_version']
};

// Sans choix valable : tous les outils.
export function selectTools(tools, wanted = '') {
  const packs = String(wanted).split(',').map(name => name.trim()).filter(name => Object.hasOwn(TOOL_PACKS, name));
  if (!packs.length) return tools;
  const names = new Set([...BASE, ...packs.flatMap(name => TOOL_PACKS[name])]);
  return tools.filter(tool => names.has(tool.name));
}
