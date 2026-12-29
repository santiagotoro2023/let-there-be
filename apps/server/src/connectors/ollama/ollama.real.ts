import { speaksWithOllama } from './suite.ts'

// One that holds only `qwen3:0.6b`: docker run -d -p 127.0.0.1:11434:11434 ollama/ollama:0.40.26
const address = new URL(process.env.OLLAMA_URL ?? 'http://127.0.0.1:11434/')

speaksWithOllama(() => Promise.resolve({ address, close: () => Promise.resolve() }))
