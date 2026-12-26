// The mod's files import each other as `./x.js`; here Node runs the `.ts` itself.
import { registerHooks } from 'node:module'

registerHooks({
  resolve: (name, context, next) => next(/^\.\/\w+\.js$/.test(name) && context.parentURL?.endsWith('.ts') ? name.replace(/js$/, 'ts') : name, context),
})
