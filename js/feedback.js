/** 把提示写进横幅，避免用 innerHTML。 */
export function showFeedback(container, level, title, detail) {
  container.className = level && level !== 'none' ? `banner ${level}` : 'banner';
  container.replaceChildren();
  const heading = document.createElement('strong');
  heading.textContent = title;
  container.append(heading);
  if (detail) {
    const text = document.createElement('span');
    text.textContent = detail;
    container.append(text);
  }
}
