package main

import (
	"fmt"
	"strings"
)

// One line of NGINX, with what stands in its braces.
type directive struct {
	Name  string
	Args  []string
	File  string
	Line  int
	Block []*directive
}

func (d *directive) arg(at int) string {
	if at < len(d.Args) {
		return d.Args[at]
	}
	return ""
}

func all(block []*directive, name string) []*directive {
	found := []*directive{}
	for _, one := range block {
		if one.Name == name {
			found = append(found, one)
		}
	}
	return found
}

type confReader struct {
	text []rune
	at   int
	line int
	file string
}

func (r *confReader) fail(what string) error {
	return fmt.Errorf("%s in %s:%d", what, r.file, r.line)
}

// The next word, or one of `;`, `{`, `}`. Nothing: the end.
func (r *confReader) next() (word string, sign rune, err error) {
	for r.at < len(r.text) {
		switch one := r.text[r.at]; {
		case one == '\n':
			r.line++
			r.at++
		case one == ' ' || one == '\t' || one == '\r':
			r.at++
		case one == '#':
			for r.at < len(r.text) && r.text[r.at] != '\n' {
				r.at++
			}
		case one == ';' || one == '{' || one == '}':
			r.at++
			return "", one, nil
		default:
			word, err := r.word()
			return word, 0, err
		}
	}
	return "", 0, nil
}

func (r *confReader) word() (string, error) {
	var found strings.Builder
	quote := rune(0)
	if one := r.text[r.at]; one == '"' || one == '\'' {
		quote = one
		r.at++
	}
	for r.at < len(r.text) {
		one := r.text[r.at]
		if one == '\n' {
			r.line++
		}
		switch {
		case one == '\\' && r.at+1 < len(r.text):
			// Only what would end the word loses its backslash, as in NGINX itself.
			after := r.text[r.at+1]
			if after != '"' && after != '\'' && after != '\\' {
				found.WriteRune(one)
			}
			found.WriteRune(after)
			r.at += 2
			continue
		case quote != 0 && one == quote:
			r.at++
			return found.String(), nil
		case quote == 0 && one == '$' && r.at+1 < len(r.text) && r.text[r.at+1] == '{':
			found.WriteString("${")
			r.at += 2
			for r.at < len(r.text) && r.text[r.at] != '}' && r.text[r.at] != '\n' {
				found.WriteRune(r.text[r.at])
				r.at++
			}
			continue
		case quote == 0 && one == '}' && strings.Contains(found.String(), "${") && strings.LastIndex(found.String(), "${") > strings.LastIndex(found.String(), "}"):
			// The end of a variable, not of a block.
		case quote == 0 && strings.ContainsRune(" \t\r\n;{}", one):
			if one == '\n' {
				r.line--
			}
			return found.String(), nil
		}
		found.WriteRune(one)
		r.at++
	}
	if quote != 0 {
		return "", r.fail("a quote is not closed")
	}
	return found.String(), nil
}

// Another language stands in there. Only its braces count.
func (r *confReader) skip() error {
	for depth := 1; r.at < len(r.text); r.at++ {
		switch r.text[r.at] {
		case '\n':
			r.line++
		case '{':
			depth++
		case '}':
			if depth--; depth == 0 {
				r.at++
				return nil
			}
		}
	}
	return r.fail("a brace is not closed")
}

func (r *confReader) block(inside bool) ([]*directive, error) {
	found := []*directive{}
	var now *directive
	for {
		word, sign, err := r.next()
		if err != nil {
			return nil, err
		}
		switch {
		case sign == 0 && word == "" && r.at >= len(r.text):
			if now != nil || inside {
				return nil, r.fail("the file ends too early")
			}
			return found, nil
		case sign == 0 && now == nil:
			now = &directive{Name: word, Args: []string{}, File: r.file, Line: r.line}
		case sign == 0:
			now.Args = append(now.Args, word)
		case sign == '}':
			if now != nil || !inside {
				return nil, r.fail(`unexpected "}"`)
			}
			return found, nil
		case now == nil:
			return nil, r.fail(fmt.Sprintf("unexpected %q", sign))
		case sign == ';':
			found = append(found, now)
			now = nil
		default:
			if strings.HasSuffix(now.Name, "_by_lua_block") {
				err = r.skip()
			} else {
				now.Block, err = r.block(true)
			}
			if err != nil {
				return nil, err
			}
			found = append(found, now)
			now = nil
		}
	}
}

func parseNginx(text, file string) ([]*directive, error) {
	r := &confReader{text: []rune(text), line: 1, file: file}
	return r.block(false)
}

func walk(block []*directive, do func(*directive)) {
	for _, one := range block {
		do(one)
		walk(one.Block, do)
	}
}
