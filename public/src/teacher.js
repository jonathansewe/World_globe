// The guide and its source links also work with scripts disabled.
const printButton = document.getElementById('print-guide');
if (typeof window.print === 'function') {
  printButton.addEventListener('click', () => window.print());
  printButton.hidden = false;
}
