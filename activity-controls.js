function shuffle(values, avoidOriginal = false) {
  const list = [...values];
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  if (avoidOriginal && list.length > 1 && list.every((item,i) => item === values[i])) list.push(list.shift());
  return list;
}

export function mountActivity(root, exercise, words, changed) {
  root.replaceChildren();
  root.disabled = false;
  function group(className) {
    const node = document.createElement('div');
    node.className = className;
    root.append(node);
    return node;
  }
  function button(parent, text, click) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'button secondary';
    b.textContent = text;
    b.onclick = click;
    parent.append(b);
    return b;
  }
  const bank = group('tile-bank');
  if (exercise.mode === 'story') {
    for (const text of shuffle(exercise.choices)) {
      const b = button(bank, text, () => {
        for (const option of bank.children) option.setAttribute('aria-pressed', String(option === b));
        changed(text, text === exercise.solution);
      });
      b.setAttribute('aria-pressed', 'false');
    }
  } else if (exercise.mode === 'puzzle') {
    const line = group('tile-line');
    root.prepend(line);
    function update() {
      const text = Array.from(line.children, b => b.textContent).join(' ');
      changed(bank.childElementCount ? '' : text);
    }
    for (const token of shuffle(exercise.tokens, true)) {
      const b = button(bank, token, () => {
        (b.parentNode === bank ? line : bank).append(b);
        update();
      });
    }
  } else {
    bank.className = 'pair-grid';
    const columns = [document.createElement('div'), document.createElement('div')];
    bank.append(...columns);
    const members = exercise.members;
    const assignments = new Map();
    const left = new Map();
    let selected;
    const label = p => words[p.words[0]][1];
    for (const p of members) {
      const b = button(columns[0], label(p), () => {
        selected = p;
        for (const [member, node] of left) node.setAttribute('aria-pressed', String(member === selected));
      });
      b.setAttribute('aria-pressed','false');
      left.set(p,b);
    }
    for (const p of shuffle(members)) button(columns[1], p.lb, () => {
      if (!selected) return;
      for (const [member, partner] of assignments) {
        if (partner === p) { assignments.delete(member); left.get(member).textContent = label(member); }
      }
      assignments.set(selected,p);
      left.get(selected).textContent = label(selected) + ' · ' + p.lb;
      left.get(selected).setAttribute('aria-pressed','false');
      selected = null;
      const complete = assignments.size === members.length;
      changed(complete ? members.map(m => label(m) + ' – ' + assignments.get(m).lb).join(' · ') : '',
        complete && members.every(m => assignments.get(m) === m));
    });
  }
}
