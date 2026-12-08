// The GLB contains unit-height EZ-Tree crowns, each baked at two detail levels.
// AssetLoader shares the source meshes and maps between park props and wild trees.
const ROOT = '/assets/trees/ez-tree/';

export async function loadEzTrees({ config, assets }) {
  if (config.treeStyle !== 'ez') return null;
  const sources = await Promise.all([
    assets.loadGLTF(ROOT + 'models.glb'),
    assets.loadTexture(ROOT + 'ash.webp', { srgb: true }),
    assets.loadTexture(ROOT + 'pine.webp', { srgb: true }),
  ]).catch(error => {
    console.warn('[trees] EZ-Tree assets unavailable, using classic trees.', error);
    return null;
  });
  if (!sources) return null;
  const [model, ash, pine] = sources;
  return {
    ash, pine,
    geometry(name, detail, height, spread = 1) {
      const part = (suffix) => model.scene.getObjectByName(name + '_' + detail + '_' + suffix)
        .geometry.clone().scale(height * spread, height, height * spread);
      return { trunk: part('branches'), foliage: part('leaves') };
    },
  };
}
