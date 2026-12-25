import {ordered} from '../shared/registry.js'
import {chatgpt} from './chatgpt.js'
import {gemini} from './gemini.js'
export const adapters=ordered([chatgpt,gemini])
