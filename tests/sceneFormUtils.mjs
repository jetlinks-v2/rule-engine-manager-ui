import { buildSync } from 'esbuild'
import { fileURLToPath } from 'node:url'

// 按生产依赖图加载表单转换，只有生成的实例编号需要可重复。
const { outputFiles } = buildSync({
  entryPoints: [fileURLToPath(new URL('../views/SceneLinkage/utils.ts', import.meta.url))],
  bundle: true, platform: 'node', format: 'cjs', write: false, external: ['@jetlinks-web/utils'],
})
let nextId = 0
const module = { exports: {} }
new Function('module', 'require', outputFiles[0].text)(module, id => {
  if (id === '@jetlinks-web/utils') return { randomNumber: () => ++nextId }
  throw new Error('Unexpected dependency: ' + id)
})
export default module.exports
