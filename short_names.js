 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
(function (root) {
    'use strict';

    
    
    var WHITE = /^(PE-?X(-?[abc])?|PEX(-?[abc])?|PE-?RT|PE|RT|EVOH|PP-?R(CT)?|PPR|PVC|PVDF|PN\d*|DN\d*|Dn\d*|XPS|EPDM|FPM|NBR|NTC|DIN|IP\d+|AISI|Al|HP|II|III|Kv|RS-?485|eBUS|LED|UV|SDR\d*|SN\d*|PTFE|PET|LS|NO|NC|AC|DC|PWM|DHW|WiFi|Wi-Fi|GSM|USB|LoRa|ZigBee|Bluetooth|UTP|FTP|R[pc]?|G)$/i;

    
    var MODEL_CODE = /^(?:H\d{3,4}\+?|ZE-\d{2,3}|EX-\d{2,3})$/;
    
    var CYR_SERIES = /^(АНТИЛ[ЕЁ]Д|ПРОТЕКТ)$/i;
    var CYR_SERIES_CASE = /^ПРО$/;
    
    var CYR_CODE = /^[А-ЯЁ]{2,5}-\d[\d\-]*$/;
    
    var UNIT_AFTER = /^(мм|см|м|л|кг|г|шт|вых|кВт|Вт|А|В|бар|°C|°|МПа|кПа|м²|м³|секц|секций|секции|контура|контуров|конт|Гц|МГц|мкм)\.?[,;)]?$/i;

    function stripPunct(w) {
        var m = /^([("'«\[]*)(.*?)([)"'»\],;:.]*)$/.exec(w);
        return m ? { pre: m[1], core: m[2], post: m[3] } : { pre: '', core: w, post: '' };
    }

    
    function isModelWord(core) {
        if (!core) return false;
        if (/^ВВГнг/.test(core)) return false;                       
        if (CYR_SERIES.test(core) || CYR_SERIES_CASE.test(core)) return true;
        if (CYR_CODE.test(core)) return true;
        
        if (/[А-Яа-яЁё]/.test(core)) return false;
        
        if (MODEL_CODE.test(core)) return true;
        
        
        if (/^\d/.test(core)) return false;                              
        if (/\d/.test(core)) {
            var runs = core.match(/[A-Za-z]+/g) || [];
            var longest = 0;
            for (var r = 0; r < runs.length; r++) if (runs[r].length > longest) longest = runs[r].length;
            if (longest <= 2) return false;
        }
        
        var parts = core.split('/');
        var hasLat2 = false;
        for (var i = 0; i < parts.length; i++) {
            if (/[A-Za-z]{2,}/.test(parts[i]) && !WHITE.test(parts[i])) { hasLat2 = true; break; }
        }
        return hasLat2;
    }

    function tidy(s) {
        s = s.replace(/\(\s*[,;]?\s*\)/g, '');                          
        s = s.replace(/\(\s*[,;]\s*/g, '(').replace(/\s*[,;]\s*\)/g, ')');
        s = s.replace(/\s+([,;.)])/g, '$1').replace(/([(])\s+/g, '$1');
        s = s.replace(/(^|[\s(])[,;]+\s*/g, '$1');                      
        s = s.replace(/,\s*,+/g, ',');
        s = s.replace(/\s{2,}/g, ' ').trim();
        s = s.replace(/^[\s,;:\-–—]+|[\s,;:\-–—]+$/g, '');
        return s;
    }

    function cyrCount(s) { return (String(s).match(/[А-Яа-яЁё]/g) || []).length; }

    
    
    function stripFlat(name) {
        var words = String(name || '').split(/\s+/);
        var out = [];
        var prevRemoved = false;
        var removed = 0;
        var carryOpen = '';
        for (var i = 0; i < words.length; i++) {
            var p = stripPunct(words[i]);
            var drop = isModelWord(p.core);
            
            if (!drop && prevRemoved && /^[A-Z]\d$/.test(p.core)) drop = true;
            
            if (!drop && prevRemoved && /^\d\.\d$/.test(p.core)) {
                var nextV = stripPunct(words[i + 1] || '').core;
                if (!UNIT_AFTER.test(nextV)) drop = true;
            }
            
            
            if (!drop && prevRemoved && /^\d{3,}$/.test(p.core)) {
                var next = stripPunct(words[i + 1] || '').core;
                if (!UNIT_AFTER.test(next)) drop = true;
            }
            if (drop) {
                removed++;
                prevRemoved = true;
                
                if (/\(/.test(p.pre) && !/\)/.test(p.post)) carryOpen = '(';
                else if (/\)/.test(p.post) && !/\(/.test(p.pre) && out.length) out[out.length - 1] += ')';
                continue;
            }
            prevRemoved = false;
            out.push(carryOpen + words[i]);
            carryOpen = '';
        }
        return { text: out.join(' '), removed: removed };
    }

    
    
    
    
    
    var Q = '(?:"\'|"|”|\'\'|’’|″)';
    var PFX = '(?:R[pc]?|G|D)?';
    var NUM = '\\d+(?:[.,]\\d+)?(?:\\/\\d+)?';
    var SPEC_INCH = new RegExp('^\\d+(?:\\/\\d+)?' + Q + '$');
    var SPEC_DIM = new RegExp('^' + PFX + NUM + Q + '?(?:[xх×\\/]' + PFX + NUM + Q + '?)+$', 'i');
    var SPEC_DIAM = /^(?:D[Nn]?|Ø)\d+$/;
    var SPEC_THREAD_TAIL = /^\d+[xх×](?:R[pc]?|G)$/i;          
    var SPEC_GENDER = /^(?:ВР|НР|ВН|НВ|ВПр|НПр|(?:ВР|НР|ВН|НВ|ВПр|НПр|Н|В)(?:[\/-](?:ВР|НР|ВН|НВ|ВПр|НПр|Н|В|накидная))+)$/;
    var SPEC_LETTER = /^(?:R[pc]?|G)$/;                                 
    var SPEC_PUMP = /^\d+\/\d+-\d+$/;                                   
    var SPEC_DN_WORD = /^D[Nn]$/;
    var SPEC_KV_WORD = /^Kv$/i;
    var IS_NUM = /^\d+(?:[.,]\d+)?$/;

    function isSpecWord(core, next) {
        if (!core) return false;
        if (SPEC_INCH.test(core) || SPEC_DIM.test(core) || SPEC_DIAM.test(core)) return true;
        if (SPEC_THREAD_TAIL.test(core) || SPEC_GENDER.test(core) || SPEC_PUMP.test(core)) return true;
        if (SPEC_LETTER.test(core) && SPEC_INCH.test(next || '')) return true;
        return false;
    }

    function stripSpecs(name) {
        var s = String(name || '')
            .replace(/\((?:п|м|п-м|м-м|п-п|м-п)\)/g, '')   
            .replace(/\s+с\s+(?:наружной|внутренней)\s+резьбой/gi, '')
            .replace(/\s*\((?:Газо-жидкостная|Жидкостная|Бабочка|Рычаг)\)/gi, '');
        
        if (/Коллектор/i.test(s)) {
            s = s.replace(/\S*["”'’][xх×](\d+)(?:\s+вых\.?)?/gi, '$1 вых.');
        }
        
        var cable = /^(?:Кабель|Провод)/i.test(s);
        var words = s.split(/\s+/);
        var out = [];
        for (var i = 0; i < words.length; i++) {
            
            var p = { core: words[i].replace(/^\(+/, '').replace(/[,;.)]+$/, '') };
            var nextCore = (words[i + 1] || '').replace(/^\(+/, '').replace(/[,;.)]+$/, '');
            if (SPEC_KV_WORD.test(p.core) && IS_NUM.test(nextCore)) { i++; continue; }          
            if (SPEC_DN_WORD.test(p.core) && IS_NUM.test(nextCore)) { i++; continue; }          
            if (cable && /^\d+[xх×]/.test(p.core)) { out.push(words[i]); continue; }
            if (/^[xх×]$/i.test(p.core)) continue;                                    
            if (isSpecWord(p.core, nextCore)) {
                
                if (/^\d\/\d/.test(p.core) && out.length && /^\d$/.test(stripPunct(out[out.length - 1]).core)) out.pop();
                
                var closing = (words[i].match(/\)+$/) || [''])[0];
                if (closing && out.length) {
                    var soFar = out.join(' ');
                    var open = (soFar.match(/\(/g) || []).length - (soFar.match(/\)/g) || []).length;
                    if (open > 0) out[out.length - 1] += closing.slice(0, open);
                }
                
                if (/^(?:мм|см)[,;.)]*$/.test(nextCore) && !SPEC_GENDER.test(p.core)) i++;
                
                if (SPEC_GENDER.test(p.core) && out.length && /^(?:с|со)$/i.test(out[out.length - 1])) out.pop();
                
                if (/накидная$/.test(p.core) && /^гайка/.test(nextCore)) i++;
                continue;
            }
            out.push(words[i]);
        }
        
        return out.join(' ').replace(/(^|\s)[xх×]\s+(?=\d)/gi, '$1');
    }

    function strip(name) {
        var s = stripSpecs(name);
        
        
        
        s = s.replace(/\(([^()]*)\)/g,function (m, inner) {
            var r = stripFlat(inner);
            if (r.removed >= 1 && (cyrCount(r.text) < 8 || /^кроме(\s|$)/i.test(r.text))) return '';
            if (r.removed >= 2 && cyrCount(r.text) < 12) return '';
            if (!r.text) return '';
            return '(' + r.text + ')';
        });
        return tidy(stripFlat(s).text);
    }

    
    var byId = null;
    var MODEL_CATS = ['boilers_baxi', 'boilers_vaillant', 'boilers_navien', 'coolants'];

    function index() {
        if (byId) return byId;
        byId = {};
        var cat = (typeof catalog !== 'undefined') ? catalog : (root.catalog || null);
        if (!cat) return byId;
        MODEL_CATS.forEach(function (k) {
            (cat[k] || []).forEach(function (it) { if (it && it.id) byId[it.id] = { cat: k, it: it }; });
        });
        return byId;
    }

    function boilerName(it) {
        var p = it.power ? ' (' + it.power + ' кВт)' : '';
        var circ = it.circuits === 1 ? 'одноконтурный' : (it.circuits === 2 ? 'двухконтурный' : '');
        return 'Котёл газовый' + (it.cond ? ' конденсационный' : '') + (circ ? ', ' + circ : '') + p;
    }

    function coolantName(it) {
        var m = /(\d+\s*(?:л|кг))\s*$/i.exec(it.name || '');
        var vol = m ? ', ' + m[1].replace(/\s+/, ' ').replace(/(\d)(л|кг)/, '$1 $2') : '';
        return (it.type === 'water' ? 'Теплоноситель на основе воды' : 'Теплоноситель незамерзающий') + vol;
    }

     
 
 
 
 
    function shortName(item) {
        var name = String((item && item.name) || '');
        if (!name) return name;
        var hit = item && item.id ? index()[item.id] : null;
        if (hit) {
            if (hit.cat === 'coolants') return coolantName(hit.it);
            return boilerName(hit.it);
        }
        var s = strip(name);
        
        
        if ((s.match(/[А-Яа-яЁё]/g) || []).length < 4) return name;
        return s;
    }

    root.HcShortName = { of: shortName, strip: strip };
    if (typeof module !== 'undefined' && module.exports) module.exports = root.HcShortName;
})(typeof window !== 'undefined' ? window : globalThis);
