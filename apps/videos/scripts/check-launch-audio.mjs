import audit from "../audio/assets/manifests/audit.json" with { type: "json" };
import music from "../audio/assets/manifests/music.json" with { type: "json" };
import effects from "../audio/assets/manifests/sfx.json" with { type: "json" };
import mix from "../audio/sounddesign.json" with { type: "json" };

const assetsByPath = new Map();
const ids = new Set();
for (const asset of [...music, ...effects]) {
  if (assetsByPath.has(asset.file) || ids.has(asset.id)) {
    throw new Error(`Duplicate audio manifest entry: ${asset.id} (${asset.file})`);
  }
  assetsByPath.set(asset.file, asset);
  ids.add(asset.id);
}

const reviewedById = new Map();
for (const entry of audit) {
  if (reviewedById.has(entry.id)) {
    throw new Error(`Duplicate audio audit entry: ${entry.id}`);
  }
  reviewedById.set(entry.id, entry);
}

const files = new Set(Object.values(mix.samples).map(({ file }) => file));
if (mix.music) files.add(mix.music.file);
for (const file of files) {
  const asset = assetsByPath.get(file);
  if (!asset) throw new Error(`Audio used without a manifest entry: ${file}`);
  const review = reviewedById.get(asset.id);
  if (
    !review || !review.in_scope || review.severity !== "ok" ||
    !review.licence_confirmed || !review.file_ok ||
    review.file_check?.path !== file || review.licence_in_manifest !== asset.license ||
    (review.attribution_required && (!review.attribution_ok ||
      !asset.attribution || review.attribution_in_manifest !== asset.attribution))
  ) {
    throw new Error(`Audio used without a matching licence and file audit: ${file}`);
  }
}
