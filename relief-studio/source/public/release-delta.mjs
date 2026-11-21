/** Shared verifier for preview deltas and editable-source reconstruction.
 * Hashing is injected so browsers use Web Crypto and Node uses node:crypto.
 * Nothing is committed until all requested files have passed validation.
 */
const SHA256 = /^[a-f0-9]{64}$/;

export async function applySourceEdits(source, change, name, hash) {
  if (typeof source !== 'string' || !change || !SHA256.test(change.base)
      || !SHA256.test(change.result) || !Array.isArray(change.edits)) {
    throw Error('Invalid release delta: ' + name);
  }
  if (await hash(source) !== change.base) {
    throw Error('Unknown source; refusing overwrite: ' + name);
  }

  const lines = source.split('\n');
  let previousEnd = 0;
  for (const edit of change.edits) {
    if (!Array.isArray(edit) || edit.length !== 3) throw Error('Invalid source edit: ' + name);
    const [at, count, added] = edit;
    if (!Number.isInteger(at) || !Number.isInteger(count) || at < previousEnd || count < 0
        || at + count > lines.length || !Array.isArray(added)
        || added.some(line => typeof line !== 'string' || line.includes('\n'))) {
      throw Error('Invalid source edit: ' + name);
    }
    previousEnd = at + count;
  }
  for (const [at, count, added] of [...change.edits].reverse()) {
    lines.splice(at, count, ...added);
  }
  const result = lines.join('\n');
  if (await hash(result) !== change.result) throw Error('Release Prüfsumme: ' + name);
  return result;
}

export async function applyVerifiedDelta(files, patch, version, names, hash) {
  const changes = patch?.changes;
  if (patch?.version !== version || !changes || typeof changes !== 'object'
      || Array.isArray(changes) || Object.keys(changes).length !== names.length
      || names.some(name => !Object.hasOwn(changes, name))) {
    throw Error('Invalid release package: ' + version);
  }
  const pending = [];
  for (const name of names) {
    pending.push([name, await applySourceEdits(files[name], changes[name], name, hash)]);
  }
  for (const [name, value] of pending) files[name] = value;
  return files;
}
