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
    const tiles = [];
    let pending;
    const mark = (tile, number) => {
      tile.number = number;
      tile.badge.textContent = number ?? '';
      tile.node.setAttribute('aria-pressed', String(number !== undefined));
      tile.node.setAttribute('aria-label', number ? tile.label + ', Paar ' + number : tile.label);
      if (number) tile.node.dataset.pair = String(number);
      else delete tile.node.dataset.pair;
    };
    function choose(tile) {
      if (tile.number) {
        const number = tile.number;
        for (const other of tiles) if (other.number === number) mark(other);
        if (pending === tile) pending = undefined;
      } else if (pending && tile.side !== pending.side) {
        mark(tile, pending.number);
        pending = undefined;
      } else {
        if (pending) mark(pending);
        let number = 1;
        while (tiles.some(other => other.number === number)) number++;
        mark(tile, number);
        pending = tile;
      }
      if (!tiles.every(other => other.number) || pending) {
        changed('', false);
        return;
      }
      const pairs = tiles.filter(other => other.side === 0).map(left => [
        left, tiles.find(right => right.side === 1 && right.number === left.number)
      ]);
      changed(pairs.map(([left,right]) => left.label + ' – ' + right.label).join(' · '),
        pairs.every(([left,right]) => left.member === right.member));
    }
    for (const [side, column] of columns.entries()) {
      for (const member of side === 0 ? members : shuffle(members)) {
        const label = side === 0 ? words[member.words[0]][1] : member.lb;
        const tile = {side, member, label};
        tile.node = button(column, label, () => choose(tile));
        tile.badge = document.createElement('span');
        tile.badge.className = 'pair-number';
        tile.badge.setAttribute('aria-hidden', 'true');
        tile.node.prepend(tile.badge);
        mark(tile);
        tiles.push(tile);
      }
    }
  }
}
