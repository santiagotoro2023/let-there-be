import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { LeadContext, Markdown } from './Markdown'

const draw = (text: string) =>
  renderToStaticMarkup(<Markdown text={text} />)
    .replace(/^<div[^>]*>|<\/div>$/g, '')
    .replace(/ class="[^"]*"/g, '')

describe('Markdown', () => {
  it('draws what models write', () => {
    expect(draw('Some **strong** and *quiet* words, `a < b` &amp; more')).toBe(
      '<p>Some <strong>strong</strong> and <em>quiet</em> words, <code>a &lt; b</code> &amp; more</p>',
    )
    expect(draw('- one\n- two\n  1. first')).toBe(
      '<ul><li>one</li><li>two<ol start="1"><li>first</li></ol></li></ul>',
    )
    expect(draw('| a | b |\n|---|--:|\n| 1 | **2** |')).toContain(
      '<td>1</td><td data-align="right"><strong>2</strong></td>',
    )
    expect(draw('- [x] done\n- [ ] open')).toBe('<ul><li>\u2611 done</li><li>\u2610 open</li></ul>')
  })

  it('puts headings below the title of the page', () => {
    expect(draw('# One\n\n###### Six\n\n## Two')).toBe('<h2>One</h2><h3>Six</h3><h3>Two</h3>')
    // Many texts begin with the second level.
    expect(draw('## One\n\n### Two\n\n#### Three')).toBe('<h2>One</h2><h3>Two</h3><h4>Three</h4>')
    expect(draw('> # Said')).toBe('<blockquote><p><strong>Said</strong></p></blockquote>')
  })

  it('shows HTML as the text it is', () => {
    const drawn = draw('<script>alert(1)</script>\n\nand <img src=x onerror=alert(1)> here')
    expect(drawn).not.toMatch(/<(?:script|img)/)
    expect(drawn).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
  })

  it('loads no picture, and only links to where links may go', () => {
    const drawn = draw('![a cat](https://example.org/cat.png)')
    expect(drawn).toContain('href="https://example.org/cat.png"')
    expect(drawn).toContain('rel="noopener noreferrer"')
    expect(drawn).not.toContain('<img')
    for (const href of [
      'javascript:alert(1)',
      'JaVaScRiPt:alert(1)',
      'data:text/html,x',
      '//evil.example',
    ]) {
      expect(draw(`[click](${href})`)).not.toContain('href')
    }
  })

  it('draws half of an answer without falling over', () => {
    const whole =
      '## Title\n\n```sh\nls -la\n```\n\n| a | b |\n|---|---|\n| 1 | [x](https://a.example) |'
    for (let end = 0; end <= whole.length; end++)
      expect(() => draw(whole.slice(0, end))).not.toThrow()
  })

  it('leads to pages of ours only where somebody knows them', () => {
    const text = 'See [Alerts](/alerts) and [more](/made-up)'
    expect(draw(text)).toBe('<p>See Alerts and more</p>')
    const known = (
      <LeadContext value={(path) => (path === '/alerts' ? () => undefined : undefined)}>
        <Markdown text={text} />
      </LeadContext>
    )
    expect(renderToStaticMarkup(known)).toMatch(/<a [^>]*href="\/alerts">Alerts<\/a> and more</)
  })
})
