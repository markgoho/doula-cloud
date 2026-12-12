import sys
root = '/home/mark/github/doula-cloud/.claude/worktrees/climb-2755-engagement-record'
rnd = sys.argv[1]
rd = root + '/.impeccable/critique/' + rnd
t = open(root + '/.impeccable/critique/engagement-record-2-baseline/briefs/grader-brief-template.md').read()
ids = open(rd + '/ids-graders.md').read()
for letter in 'ABC':
    s = t.replace('IDS', ids).replace('ROUNDDIR', rd).replace('ROOT', root).replace('ORIGIN', 'http://localhost:5273').replace('LETTER', letter)
    open(rd + '/grader-brief-' + letter + '.md', 'w').write(s)
print('ok')
