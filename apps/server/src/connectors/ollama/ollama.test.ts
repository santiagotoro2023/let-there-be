import { startOllama } from '../../../../../fakes/ollama/index.ts'
import { speaksWithOllama } from './suite.ts'

speaksWithOllama(() => startOllama())
