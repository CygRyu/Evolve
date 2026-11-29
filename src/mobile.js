// Expansion: phone helpers. Layout fixes are in src/mobile.less.

import { global } from './vars.js';
import { clearPopper } from './functions.js';

let ready = false;

// In touch mode a tap opens a building's tooltip. Tapping anywhere that
// isn't the tooltip or another button closes it again.
export function initMobile(){
    if (ready || typeof document === 'undefined'){ return; }
    ready = true;
    document.addEventListener('touchstart', function(e){
        if (!global.settings || !global.settings.touch){ return; }
        let t = e.target;
        if (!t || !t.closest){ return; }
        if (t.closest('#popper') || t.closest('.action') || t.closest('.button') || t.closest('a')){ return; }
        clearPopper();
    }, { passive: true });
}
