"""Builds the project pages from source/projects/content.json and puts each project's explanation and
page link on its card in index.html. Run after editing the content:  python3 source/build_projects.py"""
import json
import re
from html import escape
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PROJECTS = json.loads((ROOT / 'source' / 'projects' / 'content.json').read_text())['projects']


def e(text):
    return escape(str(text), quote=True)


def tree(nodes, depth=0):
    """The file hierarchy as nested lists; folders open and close with <details>."""
    out = ['<ul>']
    for node in nodes:
        note = f' <span class="note">{e(node["note"])}</span>' if node.get('note') else ''
        if node.get('children'):
            opened = ' open' if depth == 0 else ''
            out.append(f'<li><details{opened}><summary><span class="dir">{e(node["name"].rstrip("/"))}/</span>{note}</summary>'
                       f'{tree(node["children"], depth + 1)}</details></li>')
        else:
            folder = node['name'].endswith('/') or node.get('children') is not None
            kind = 'dir' if folder else 'file'
            name = node['name'].rstrip('/') + ('/' if folder else '')
            out.append(f'<li><span class="{kind}">{e(name)}</span>{note}</li>')
    return ''.join(out) + '</ul>'


def page(i, project):
    previous, following = PROJECTS[i - 1], PROJECTS[(i + 1) % len(PROJECTS)]
    badges = ''.join(f'<li><span class="medal" aria-hidden="true"><b>{e(b["mark"])}</b></span><span>{e(b["name"])}</span></li>'
                     for b in project['badges'])
    overview = ''.join(f'<p>{e(text)}</p>' for text in project['overview'])
    how = ''.join(f'<li class="glass"><h3>{e(h["heading"])}</h3><p>{e(h["text"])}</p></li>' for h in project['how'])
    steps = project['visual']['steps']
    nodes = ''.join(f'<li><span class="orb" aria-hidden="true">{n}</span><b>{e(s["label"])}</b>'
                    f'<span class="say">{e(s["caption"])}</span></li>' for n, s in enumerate(steps, 1))
    segments = ''.join(f'<button type="button" class="seg" aria-label="Step {n}: {e(s["label"])}"><i></i></button>'
                       for n, s in enumerate(steps, 1))
    github = (f'<a class="pill ghost" href="{e(project["github"])}">View on GitHub <span aria-hidden="true">↗</span></a>'
              if project.get('github') else '')
    files = ''
    if project.get('files'):
        files = f'''
    <section aria-labelledby="files-h">
      <p class="eyebrow">Files</p>
      <h2 id="files-h">File <em>hierarchy.</em></h2>
      <p class="lead">{e(project['files']['note'])}</p>
      <div class="explorer glass">
        <p class="bar"><i></i><i></i><i></i>{e(project['slug'])}/</p>
        <div class="tree" tabindex="0" role="group" aria-label="File list">{tree(project['files']['tree'])}</div>
      </div>
    </section>'''
    return f'''<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#07070a">
  <title>{e(project['title'])} · Yashraj Garnayak</title>
  <meta name="description" content="{e(project['tagline'])}">
  <link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath fill='%23ffc21a' d='M7 2h2v5h5v2H9v5H7V9H2V7h5z'/%3E%3C/svg%3E">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=DM+Sans:ital,opsz,wght@0,9..40,400;0,9..40,500;0,9..40,700;1,9..40,400&display=swap">
  <link rel="stylesheet" href="project.css">
  <script src="project.js" defer></script>
</head>
<body>
  <a class="skip" href="#main">Skip to content</a>
  <header>
    <a class="brand" href="../index.html"><span class="mark" aria-hidden="true">+</span><span>Yashraj Garnayak<small>Cloud &amp; DevOps</small></span></a>
    <nav aria-label="Main"><a href="../index.html#work">All projects</a><a href="../index.html#contact">Contact</a></nav>
  </header>
  <main id="main">
    <section class="intro" aria-labelledby="title">
      <p class="eyebrow">{e(project['kind'])} · {e(project['date'])}</p>
      <h1 id="title">{e(project['title'])}</h1>
      <p class="tagline">{e(project['tagline'])}</p>
      <h2 class="sr">Skills used</h2>
      <ul class="badges">{badges}</ul>
      <p class="actions"><a class="pill" href="#visual">Watch the walkthrough <span aria-hidden="true">↓</span></a>{github}</p>
    </section>

    <section id="visual" aria-labelledby="visual-h">
      <p class="eyebrow">Video walkthrough</p>
      <h2 id="visual-h">{e(project['visual']['title'])}</h2>
      <p class="lead">An animated diagram of the steps. It is drawn on the page, not a screen recording.</p>
      <div class="player glass" data-seconds="4">
        <div class="screen"><ol class="flow">{nodes}</ol><p class="caption" aria-live="polite"></p></div>
        <div class="controls">
          <button type="button" class="prev" aria-label="Previous step">‹</button>
          <button type="button" class="play" aria-label="Play">▶</button>
          <button type="button" class="next" aria-label="Next step">›</button>
          <div class="segments">{segments}</div>
          <span class="count" aria-hidden="true"></span>
        </div>
      </div>
    </section>

    <section aria-labelledby="about-h">
      <p class="eyebrow">Overview</p>
      <h2 id="about-h">What it <em>is.</em></h2>
      <div class="prose">{overview}</div>
    </section>

    <section aria-labelledby="how-h">
      <p class="eyebrow">Inside</p>
      <h2 id="how-h">How it <em>works.</em></h2>
      <ol class="how">{how}</ol>
    </section>
{files}
    <nav class="pager" aria-label="More projects">
      <a class="glass" href="{e(previous['slug'])}.html"><small>Previous project</small>{e(previous['title'])}</a>
      <a class="glass" href="{e(following['slug'])}.html"><small>Next project</small>{e(following['title'])}</a>
    </nav>
  </main>
</body>
</html>
'''


def update_cards():
    """Each card's code window gets the explanation to scroll to, and a link to the project's page."""
    path = ROOT / 'index.html'
    html = path.read_text()
    items = re.findall(r'          <li tabindex="0">\n.*?\n          </li>\n', html, flags=re.S)
    assert len(items) == len(PROJECTS), f'{len(items)} cards, {len(PROJECTS)} projects'
    plain = lambda text: re.sub(r'\W+', '', text).lower()
    for card, project in zip(items, PROJECTS):
        title = re.search(r'<h3>(.*?)</h3>', card).group(1)
        assert plain(title) == plain(escape(project['title'], quote=False)), (title, project['title'])
        # undo a previous run, so building twice gives the same page
        new = re.sub(r'<div class="scroll"[^>]*>(<pre>.*?</pre>)<div class="explain">.*?</ul></div></div>',
                     r'\1', card, flags=re.S)
        lines = ''.join(f'<li>{e(line)}</li>' for line in project['card_explain'])
        new, count = re.subn(
            r'<pre>.*?</pre>',
            lambda m: (f'<div class="scroll" tabindex="0" role="group" aria-label="Code and explanation">{m.group(0)}'
                       f'<div class="explain"><p>What this means</p><ul>{lines}</ul></div></div>'),
            new, flags=re.S)
        assert count == 1, title
        # one row of links at the foot of the card: the project's page, and GitHub where there is a repository
        new = re.sub(r'            <p class="actions">.*?</p>\n', '', new)
        new = re.sub(r'            <a href="https://github\.com/[^"]+">.*?</a>\n', '', new)
        github = (f'<a href="{e(project["github"])}" aria-label="{e(project["title"])} on GitHub">GitHub ↗</a>'
                  if project.get('github') else '')
        actions = (f'            <p class="actions"><a class="open" href="projects/{project["slug"]}.html" '
                   f'aria-label="View the {e(project["title"])} page">View project →</a>{github}</p>\n')
        new = new.replace('            <div class="code">', actions + '            <div class="code">')
        html = html.replace(card, new)
    path.write_text(html)


if __name__ == '__main__':
    out = ROOT / 'projects'
    out.mkdir(exist_ok=True)
    for i, project in enumerate(PROJECTS):
        assert re.fullmatch(r'[a-z0-9-]+', project['slug']), project['slug']
        (out / f'{project["slug"]}.html').write_text(page(i, project))
    update_cards()
    print('built', len(PROJECTS), 'project pages and updated the cards')
