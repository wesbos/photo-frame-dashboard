// Entry point. Order matters: each module attaches to the shared window.App.
// Fonts are bundled (no Google Fonts CDN), so the page renders the same offline on the frame.
import '@fontsource-variable/archivo/wdth.css';
import '@fontsource/instrument-serif/400.css';
import '@fontsource/instrument-serif/400-italic.css';
import './icons.js';
import './data.js';
import './app.js';
import './theme.js';
import './settings.js';
import './system.js';
import './updates.js';
import './weather.js';
import './mealplan.js';
import './album.js';
import './slideshow.js';
import './holidays.js';
import './transit.js';
import './commute.js';
import './views/home.js';
import './views/calendar.js';
import './views/meals.js';
import './views/weather.js';
import './views/photos.js';
import './views/routines.js';
import './views/ambient.js';
import './diag.js';
import './config.js'; // last: loads family.json, then calls App.start()
