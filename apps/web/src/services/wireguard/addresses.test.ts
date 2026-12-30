import { expect, it } from 'vitest'
import { isHostName, isNetwork, isPlace, partsOf, placesOf, shortPlace } from './addresses'

it('knows an address from a network and from a mistake', () => {
  for (const one of ['10.0.0.5', '192.168.1.0/24', 'fd00::1', 'fd00::/64']) {
    expect(isPlace(one), one).toBe(true)
  }
  for (const one of ['10.0.0', '10.0.0.256', '10.0.0.0/33', 'router', '10.0.0.5.', 'fd00', '1:2']) {
    expect(isPlace(one), one).toBe(false)
  }
  expect(isNetwork('10.0.0.5')).toBe(false)
  expect(isHostName('home.example.com')).toBe(true)
  expect(isHostName('10.0.0.256')).toBe(false)
})

it('reads a list however it was typed, and writes one machine as one', () => {
  expect(partsOf(' 10.0.0.1, 10.0.0.2\n10.0.0.3 ')).toEqual(['10.0.0.1', '10.0.0.2', '10.0.0.3'])
  expect(['10.0.0.1/32', '10.0.0.0/24', 'fd00::1/128'].map(shortPlace)).toEqual([
    ...['10.0.0.1', '10.0.0.0/24', 'fd00::1'],
  ])
})

it('finds the machines of the apps, each once', () => {
  const app = (name: string, address: string) => ({ name, address })
  expect(
    placesOf([
      app('Proxmox', 'https://10.0.0.2:8006/'),
      app('Ollama', 'http://10.0.0.7:11434/'),
      app('Notes', 'http://10.0.0.7:3000/'),
      app('Wiki', 'https://wiki.example.com/'),
    ]),
  ).toEqual([
    { address: '10.0.0.2', names: ['Proxmox'] },
    { address: '10.0.0.7', names: ['Ollama', 'Notes'] },
  ])
})
