const year = new Date().getFullYear();
const footerYear = document.querySelector('.footer-year');
if (footerYear) {
  footerYear.textContent = year;
}
