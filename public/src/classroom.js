// Only the teacher's explicit link click opens a third-party page.
export function setupClassroom(read, pause) {
  const element = (id) => document.getElementById(id);
  const dialog = element('classroom');
  const picker = element('lesson-picker');
  const list = element('lesson-order');
  const source = element('lesson-source');
  const message = element('lesson-message');
  let catalog;
  let queue = [];
  let index = 0;

  function render() {
    list.replaceChildren(...queue.map((entry, position) => {
      const li = document.createElement('li');
      const button = document.createElement('button');
      button.textContent = entry.title;
      if (position === index) button.setAttribute('aria-current', 'step');
      button.onclick = () => { index = position; render(); element('lesson-title').focus(); };
      li.append(button);
      return li;
    }));
    const row = queue[index];
    element('lesson-content').hidden = !row;
    element('previous-lesson').disabled = index === 0;
    element('next-lesson').disabled = index >= queue.length - 1;
    element('remove-lesson').disabled = !row;
    element('add-lesson').disabled = queue.includes(catalog[picker.selectedIndex]);
    message.textContent = row ? 'Lesson ' + (index + 1) + ' of ' + queue.length : 'Choose a lesson to start.';
    if (!row) return;
    element('lesson-title').textContent = row.title;
    element('lesson-text').textContent = row.text;
    element('lesson-prompt').textContent = row.prompt;
    source.href = 'https://svs.gsfc.nasa.gov/' + encodeURIComponent(row.id) + '/';
    source.textContent = 'Open NASA Scientific Visualization Studio #' + row.id + ' (new tab)';
  }

  element('open-classroom').onclick = async () => {
    pause();
    dialog.showModal();
    if (catalog) return;
    message.textContent = 'Loading lessons…';
    try {
      const { lessons } = await read('data/lessons.json');
      if (!lessons?.length || !lessons.every((row) => Number.isSafeInteger(row.id) && row.title && row.prompt && row.text)) {
        throw Error('Invalid lessons');
      }
      catalog = lessons;
      queue = [...lessons];
      picker.replaceChildren(...catalog.map((item) => new Option(item.title)));
      element('lesson-tools').hidden = false;
      render();
    } catch {
      message.textContent = 'Lessons unavailable. Close and reopen to try again. The atlas still works.';
    }
  };
  picker.onchange = render;
  element('previous-lesson').onclick = () => { index--; render(); };
  element('next-lesson').onclick = () => { index++; render(); };
  element('remove-lesson').onclick = () => {
    picker.selectedIndex = catalog.indexOf(queue[index]);
    queue.splice(index, 1);
    index = Math.max(0, Math.min(index, queue.length - 1));
    render();
  };
  element('add-lesson').onclick = () => { queue.push(catalog[picker.selectedIndex]); render(); };
}
