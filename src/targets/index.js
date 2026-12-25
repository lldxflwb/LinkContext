import {ordered} from '../shared/registry.js'
import {chatgpt} from './chatgpt.js'
import {gemini} from './gemini.js'
import {moreAdapters} from './more.js'
export const adapters=ordered([chatgpt,gemini,...moreAdapters])
