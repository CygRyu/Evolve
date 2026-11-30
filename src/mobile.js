// Expansion: phone helpers and the Mobile UI.
//
// The Mobile UI is a setting (global.settings.mobileUI). It is on by default
// on phones and tablets and off on PC; players can switch it either way in
// Settings. Its layout is in src/mobile.less, under html.mobileUI.
//
// When it is on:
// - a bar under the top bar shows pinned resources and opens the resource
//   sheet, the queue and log sheet, and the step selector (x1/x10/x25/x100);
// - a tab bar at the bottom replaces the main tab row;
// - buildings are full-width rows with their cost and a build button.
//
// The resource and log sheets are the game's own left column, shown as a
// bottom sheet, so everything in them keeps working as on desktop.

import { global, sizeApproximation, mobileStep, resizeGame } from './vars.js';
import { loc } from './locale.js';
import { clearPopper } from './functions.js';
import { loadTab } from './index.js';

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
        if (t.closest('#popper') || t.closest('.action') || t.closest('.button') || t.closest('a') || t.closest('button')){ return; }
        clearPopper();
    }, { passive: true });

    document.addEventListener('click', pinClick, true);
    initBuildButtons();

    if (global.settings.mobileUI){
        setMobileUI(true);
    }
}

// ---------------------------------------------------------------------------
// Buildings: setAction registers each one here, so the Mobile UI can show its
// cost and build it from the row's button.

const actionList = new Map();

export function mobileAction(id, def){
    actionList.set(id, def);
}

function initBuildButtons(){
    let start = false;
    $(document).on('touchstart', '.mAct .mBuild', function(e){
        let t = e.originalEvent.touches[0];
        start = t ? { x: t.clientX, y: t.clientY } : false;
    });
    $(document).on('touchend', '.mAct .mBuild', function(e){
        // No mouse events after this tap, so the tooltip doesn't open.
        e.preventDefault();
        let t = e.originalEvent.changedTouches[0];
        if (start && t && (Math.abs(t.clientX - start.x) > 10 || Math.abs(t.clientY - start.y) > 10)){
            return; // a scroll, not a tap
        }
        build(this);
    });
    $(document).on('click', '.mAct .mBuild', function(e){
        e.preventDefault();
        build(this);
    });
}

function build(btn){
    let row = btn.closest('.action');
    let def = row ? actionList.get(row.id) : false;
    if (def){
        clearPopper();
        def.run();
        drawCost(row.id, def, true);
    }
}

function drawCost(id, def, force){
    let row = document.getElementById(id);
    if (!row){
        actionList.delete(id);
        return;
    }
    let line = row.querySelector('.mCost');
    if (!line || (!force && line.offsetParent === null)){ return; }

    let parts = [];
    let costs = false;
    try { costs = def.costs(); } catch (e){ costs = false; }
    if (costs){
        Object.keys(costs).forEach(function(res){
            if (res === 'Custom' || res === 'Structs' || typeof costs[res] !== 'function'){ return; }
            let r = global.resource[res];
            if (!r){ return; }
            let v = costs[res]();
            if (!(v > 0)){ return; }
            let cls = r.max >= 0 && v > r.max ? 'has-text-danger' : (r.amount >= v ? 'mOk' : 'has-text-caution');
            parts.push(`<span class="${cls}">${r.name} ${sizeApproximation(v,1)}</span>`);
        });
    }
    let html = parts.join(' ');
    if (html !== def.last){
        def.last = html;
        line.innerHTML = html;
    }

    let btn = row.querySelector('.mBuild');
    if (btn){
        // The step only multiplies things that cost something: gathering
        // and research happen once per tap, as with the desktop keys.
        let label = id.startsWith('tech-') ? '+' : (parts.length > 0 ? `+${mobileStep.v}` : '+1');
        if (btn.textContent !== label){
            btn.textContent = label;
            btn.setAttribute('aria-label', `${label} ${def.title()}`);
        }
    }
}

// ---------------------------------------------------------------------------
// The Mobile UI shell.

const MAX_PINS = 4;
const STEPS = [1, 10, 25, 100];
const TABS = [
    { n: 0, flag: 'showEvolve', label: 'tab_evolve' },
    { n: 1, flag: 'showCiv', label: 'tab_civil' },
    { n: 2, flag: 'showCivic', label: 'tab_civics' },
    { n: 3, flag: 'showResearch', label: 'tab_research' },
    { n: 4, flag: 'showResources', label: 'tab_resources' },
    { n: 5, flag: 'showGenetics', label: 'tech_arpa' },
    { n: 6, flag: 'showAchieve', label: 'tab_stats' },
    { n: 7, flag: false, label: 'tab_settings' }
];

let ui = { timer: false, observer: false, sheet: false, unread: 0, navSig: '', pinSig: '' };

export function setMobileUI(on){
    if (typeof document === 'undefined'){ return; }
    clearPopper();
    if (on){
        $('html').addClass('mobileUI');
        buildShell();
    }
    else {
        closeSheet();
        $('html').removeClass('mobileUI');
        removeShell();
    }
    resizeGame();
}

function buildShell(){
    if ($('#mBar').length === 0){
        let bar = $(`<div id="mBar" class="mBar">
            <button type="button" class="mPins" aria-label="${loc('mobile_resources')}"></button>
            <div class="mTools">
                <button type="button" class="mTool mOpenRes">${loc('mobile_resources')} &#9662;</button>
                <button type="button" class="mTool mOpenLog">${loc('mobile_log')} <span class="mBadge has-text-warning"></span></button>
                <button type="button" class="mTool mStep"></button>
            </div>
        </div>`);
        if ($('#topBar').length){
            $('#topBar').after(bar);
        }
        else {
            $('body').prepend(bar);
        }
        bar.find('.mPins, .mOpenRes').on('click', function(){ toggleSheet('res'); });
        bar.find('.mOpenLog').on('click', function(){ toggleSheet('log'); });
        bar.find('.mStep').on('click', function(){
            mobileStep.v = STEPS[(STEPS.indexOf(mobileStep.v) + 1) % STEPS.length];
            drawStep();
            tick();
        });
    }
    if ($('#mNav').length === 0){
        let nav = $(`<nav id="mNav" class="mNav" aria-label="Main"></nav>`);
        let more = $(`<div id="mMore" class="mMore" hidden></div>`);
        let scrim = $(`<div id="mScrim" class="mScrim"></div>`);
        $('body').append(scrim);
        $('body').append(more);
        $('body').append(nav);
        scrim.on('click', function(){ closeSheet(); hideMore(); });
        nav.on('click', 'button', function(){
            let n = $(this).data('tab');
            if (n === 'more'){
                if ($('#mMore').prop('hidden')){ showMore(); } else { hideMore(); }
            }
            else {
                goTab(Number(n));
            }
        });
        more.on('click', 'button', function(){ goTab(Number($(this).data('tab'))); });
    }
    if ($('#mSheetHead').length === 0){
        let head = $(`<div id="mSheetHead" class="mSheetHead">
            <span class="mSheetTitle has-text-warning"></span>
            <button type="button" class="mTool mPinEdit">${loc('mobile_pins')}</button>
            <button type="button" class="mTool mClose">${loc('mobile_close')}</button>
            <div class="mPinHint">${loc('mobile_pins_hint',[MAX_PINS])}</div>
        </div>`);
        $('.leftColumn').prepend(head);
        head.find('.mClose').on('click', closeSheet);
        head.find('.mPinEdit').on('click', function(){
            let on = !$('html').hasClass('mPinMode');
            if (on && global.settings.mobilePins.length === 0){
                global.settings.mobilePins = pinList().slice();
            }
            $('html').toggleClass('mPinMode', on);
            $(this).text(on ? loc('mobile_pins_done') : loc('mobile_pins'));
            ui.pinSig = '';
            tick();
        });
    }

    let log = document.getElementById('msgQueueLog');
    if (log && !ui.observer && typeof MutationObserver !== 'undefined'){
        ui.observer = new MutationObserver(function(list){
            if (ui.sheet === 'log'){ return; }
            list.forEach(function(m){ ui.unread += m.addedNodes.length; });
        });
        ui.observer.observe(log, { childList: true });
    }

    ui.navSig = '';
    ui.pinSig = '';
    drawStep();
    tick();
    if (!ui.timer){
        ui.timer = setInterval(tick, 1000);
    }
}

function removeShell(){
    if (ui.timer){
        clearInterval(ui.timer);
        ui.timer = false;
    }
    if (ui.observer){
        ui.observer.disconnect();
        ui.observer = false;
    }
    $('#mBar, #mNav, #mMore, #mScrim, #mSheetHead').remove();
    $('#resources .resource.mPinned').removeClass('mPinned');
    mobileStep.v = 1;
}

function goTab(n){
    clearPopper();
    closeSheet();
    hideMore();
    if (global.settings.civTabs !== n){
        global.settings.civTabs = n;
        if (!global.settings.tabLoad){
            loadTab(n);
        }
    }
    $('#main').scrollTop(0);
    tick();
}

function showMore(){
    closeSheet();
    $('#mMore').prop('hidden', false);
    $('html').addClass('mMoreOpen');
}

function hideMore(){
    $('#mMore').prop('hidden', true);
    $('html').removeClass('mMoreOpen');
}

function toggleSheet(kind){
    if (ui.sheet === kind){
        closeSheet();
    }
    else {
        openSheet(kind);
    }
}

function openSheet(kind){
    clearPopper();
    hideMore();
    ui.sheet = kind;
    $('html').removeClass('mSheet-res mSheet-log').addClass(`mSheet mSheet-${kind}`);
    $('#mSheetHead .mSheetTitle').text(kind === 'res' ? loc('mobile_resources') : loc('mobile_log'));
    $('.leftColumn').scrollTop(0);
    if (kind === 'log'){
        ui.unread = 0;
    }
    ui.pinSig = '';
    tick();
}

function closeSheet(){
    if (!ui.sheet && !$('html').hasClass('mSheet')){ return; }
    clearPopper();
    ui.sheet = false;
    $('html').removeClass('mSheet mSheet-res mSheet-log mPinMode');
    $('#mSheetHead .mPinEdit').text(loc('mobile_pins'));
    tick();
}

function drawStep(){
    $('#mBar .mStep').text(`${loc('mobile_step')} ×${mobileStep.v}`);
}

// Pinned resources: the player's picks, or the first few the game shows.
function pinList(){
    let shown = function(k){ return global.resource[k] && global.resource[k].display; };
    let pins = (global.settings.mobilePins || []).filter(shown);
    if (pins.length === 0 && global.settings.mobilePins.length === 0){
        pins = Object.keys(global.resource).filter(function(k){
            return shown(k) && k !== global.race.species && k !== 'Crates' && k !== 'Containers';
        }).slice(0, MAX_PINS);
    }
    return pins;
}

// In pin mode, a tap on a resource in the sheet pins or unpins it.
function pinClick(e){
    if (!global.settings.mobileUI || !$('html').hasClass('mPinMode')){ return; }
    let row = e.target && e.target.closest ? e.target.closest('#resources .resource') : null;
    if (!row || !row.id || !row.id.startsWith('res')){ return; }
    let name = row.id.substring(3);
    if (!global.resource[name]){ return; }
    e.preventDefault();
    e.stopPropagation();
    let pins = global.settings.mobilePins;
    let i = pins.indexOf(name);
    if (i >= 0){
        pins.splice(i, 1);
    }
    else {
        if (pins.length >= MAX_PINS){
            pins.pop();
        }
        pins.push(name);
    }
    ui.pinSig = '';
    tick();
}

function rate(r){
    if (r.max > 0 && r.amount >= r.max){
        return `<span class="has-text-warning">max</span>`;
    }
    let d = Number(r.diff) || 0;
    if (d === 0){
        return `<span class="mDim">0/s</span>`;
    }
    let cls = d > 0 ? 'has-text-success' : 'has-text-danger';
    return `<span class="${cls}">${d > 0 ? '+' : ''}${sizeApproximation(d,2)}/s</span>`;
}

function drawPins(){
    let pins = pinList();
    let html = pins.map(function(k){
        let r = global.resource[k];
        return `<span class="mPin"><span class="mPinName">${r.name}</span><span class="mPinAmt">${sizeApproximation(r.amount,1)}</span><span class="mPinRate">${rate(r)}</span></span>`;
    }).join('');
    let box = document.querySelector('#mBar .mPins');
    if (box && box.innerHTML !== html){
        box.innerHTML = html;
    }

    let sig = pins.join(',');
    if (ui.sheet === 'res' && sig !== ui.pinSig){
        ui.pinSig = sig;
        $('#resources .resource').each(function(){
            let name = this.id ? this.id.substring(3) : '';
            $(this).toggleClass('mPinned', pins.includes(name));
        });
    }
}

function drawNav(){
    let s = global.settings;
    let shown = TABS.filter(function(t){ return !t.flag || s[t.flag]; });
    let main = shown.filter(function(t){ return t.n <= 5; }).slice(0, 4);
    let rest = shown.filter(function(t){ return !main.includes(t); });
    let labels = shown.map(function(t){ return loc(t.label); });
    let sig = `${s.civTabs}|${shown.map(function(t){ return t.n; }).join(',')}|${labels.join(',')}`;
    if (sig === ui.navSig){ return; }
    ui.navSig = sig;

    let moreActive = rest.some(function(t){ return t.n === s.civTabs; });
    let item = function(t){
        let on = t.n === s.civTabs;
        return `<button type="button" data-tab="${t.n}" class="${on ? 'is-active has-text-warning' : ''}"${on ? ' aria-current="page"' : ''}>${loc(t.label)}</button>`;
    };
    $('#mNav').html(main.map(item).join('') + `<button type="button" data-tab="more" class="${moreActive ? 'is-active has-text-warning' : ''}" aria-haspopup="true">${loc('mobile_more')} &#9652;</button>`);
    $('#mMore').html(rest.map(item).join('') + `<a href="wiki.html" target="_blank">${loc('mobile_wiki')}</a><a href="wiki.html#changelog" target="_blank">${$('#versionLog a').text() || 'Changelog'}</a>`);
}

function drawBadge(){
    let txt = ui.unread > 0 ? (ui.unread > 99 ? '99+' : String(ui.unread)) : '';
    let b = document.querySelector('#mBar .mBadge');
    if (b && b.textContent !== txt){
        b.textContent = txt;
    }
}

// Sheets and bars need the theme's page colour, which lives in the theme CSS.
function drawBackground(){
    let pick = function(el){
        let c = el ? getComputedStyle(el).backgroundColor : '';
        return c && c !== 'transparent' && c !== 'rgba(0, 0, 0, 0)' ? c : false;
    };
    let bg = pick(document.body) || pick(document.documentElement) || '#1f2424';
    if (ui.bg !== bg){
        ui.bg = bg;
        document.documentElement.style.setProperty('--mBg', bg);
    }
}

function tick(){
    if (!global.settings.mobileUI || (typeof document !== 'undefined' && document.hidden)){ return; }
    drawBackground();
    drawNav();
    drawPins();
    drawBadge();
    actionList.forEach(function(def, id){ drawCost(id, def, false); });
}
