const { transform } = require('bloodcept:sucrase')

exports.version = '5.9.0'
exports.ModuleKind = { CommonJS: 1, ESNext: 99 }
exports.ScriptTarget = { ES2022: 9, ESNext: 99 }
exports.transpileModule = (content, { compilerOptions = {}, fileName = 'module.ts' } = {}) => {
  const commonjs = compilerOptions.module === 1
  const { code, sourceMap } = transform(content, {
    transforms: commonjs ? ['typescript', 'imports'] : ['typescript'],
    disableESTransforms: true,
    filePath: fileName,
    sourceMapOptions: { compiledFilename: fileName },
  })
  return { outputText: code, sourceMapText: JSON.stringify({ ...sourceMap, sourcesContent: [content] }), diagnostics: [] }
}
exports.transpile = (content, compilerOptions, fileName) => exports.transpileModule(content, { compilerOptions, fileName }).outputText
