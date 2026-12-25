import {adapters} from '../targets/index.js'
import {Controller} from './controller.js'
const adapter=adapters.find(a=>a.match(location))
if (adapter && window===top) new Controller(adapter).start()
