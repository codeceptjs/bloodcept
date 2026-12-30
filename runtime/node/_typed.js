// Which TypeScript files the engine can load as they are. CodeceptJS writes a JavaScript copy of a page object and of all
// it imports, for each page object again: the files they share are then transpiled and run as many times as there are pages.
const { readText, extension, isEsm, resolve } = internal

// CodeceptJS defines these for a module that has no such thing.
const SHIMMED = /__dirname|__filename|\brequire\s*\(|\bmodule\.exports\b|\bexports\./
const IMPORTS = /\b(?:from|import)\s*\(?\s*(['"])([^'"\n]+)\1/g
const files = new Map()

// The TypeScript files this one imports, or null if it needs CodeceptJS.
const importsOf = file => {
  if (files.has(file)) return files.get(file)
  let found = null
  try {
    const source = readText(file)
    if (!SHIMMED.test(source) && isEsm(file, extension(file), source)) {
      // An alias of tsconfig.json is not found by the engine, which throws.
      found = [...source.matchAll(IMPORTS)].map(match => resolve(match[2], file, true)).filter(path => /\.[mc]?ts$/.test(path) && !path.includes('/node_modules/'))
    }
  } catch {}
  files.set(file, found)
  return found
}

exports.loadable = file => {
  const seen = new Set([file])
  for (const next of seen) {
    const imports = importsOf(next)
    if (!imports) return false
    for (const path of imports) seen.add(path)
  }
  return true
}
