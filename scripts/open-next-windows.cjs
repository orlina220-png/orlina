const fs = require('node:fs');
const path = require('node:path');
const { syncBuiltinESMExports } = require('node:module');

const symlink = fs.symlinkSync;
fs.symlinkSync = (from, to, type) => {
  if (type !== undefined) return symlink(from, to, type);

  const target = path.resolve(path.dirname(to), from);
  if (fs.statSync(target, { throwIfNoEntry: false })?.isDirectory()) {
    return symlink(target, to, 'junction');
  }
  return symlink(from, to);
};
syncBuiltinESMExports();
