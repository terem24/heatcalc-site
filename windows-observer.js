 
 
 
 
 
 
 
 
(function () {
    
    window.addEventListener('DOMContentLoaded', () => {
        const inpArea = document.getElementById('inp_area');
        const chkFloors = document.getElementById('chk_floors');
        const valWin = document.getElementById('val_win');
        const chkDetailedRooms = document.getElementById('chk_detailed_rooms');

        if (!inpArea || !chkFloors || !valWin) {
            console.warn('Observer: Необходимые DOM-элементы управления не найдены.');
            return;
        }

        
        function calculateRecommendedWindows(area, isSecondFloor) {
            let windows = 5;
            if (area < 80) {
                windows = 5;
            } else if (area >= 80 && area <= 100) {
                windows = 8;
            } else if (area >= 101 && area <= 150) {
                windows = 10;
            } else if (area >= 151 && area <= 200) {
                windows = 15;
            } else {
                windows = Math.max(20, Math.round(area / 12));
            }

            if (isSecondFloor) {
                windows += 1;
            }
            return windows;
        }

        
        function calculateRecommendedRooms(tpArea, isSecondFloor) {
            if (tpArea === 0) return 0;
            
            
            let tpRoomsCount = Math.max(1, Math.ceil(tpArea / 20));
            
            
            if (isSecondFloor && typeof app !== 'undefined' && app.state && (parseFloat(app.state.tp1) || 0) > 0 && (parseFloat(app.state.tp2) || 0) > 0) {
                tpRoomsCount = Math.max(2, tpRoomsCount);
            }
            
            return tpRoomsCount;
        }

        
        function updateWindowsValue(targetValue) {
            if (parseInt(valWin.innerText) === targetValue) return;

            valWin.innerText = targetValue;
            
            
            const inputEvent = new Event('input', { bubbles: true });
            const changeEvent = new Event('change', { bubbles: true });
            valWin.dispatchEvent(inputEvent);
            valWin.dispatchEvent(changeEvent);

            
            if (typeof app !== 'undefined' && typeof app.setWin === 'function') {
                app.setWin(String(targetValue), true);
            }
        }

        
        function updateThermostatsValue(targetValue) {
            const valZones = document.getElementById('val_zones');
            if (!valZones) return;
            if (parseInt(valZones.innerText) === targetValue) return;

            valZones.innerText = targetValue;

            const inputEvent = new Event('input', { bubbles: true });
            const changeEvent = new Event('change', { bubbles: true });
            valZones.dispatchEvent(inputEvent);
            valZones.dispatchEvent(changeEvent);

            if (typeof app !== 'undefined' && typeof app.setZones === 'function') {
                app.setZones(String(targetValue), true);
            }
        }

        
        function handleAutoCalculation() {
            if (typeof app === 'undefined' || !app.state) {
                
                const area = parseInt(inpArea.value) || 150;
                const isSecondFloor = chkFloors.checked;
                const recommendedWin = calculateRecommendedWindows(area, isSecondFloor);
                updateWindowsValue(recommendedWin);
                return;
            }

            const area = parseInt(inpArea.value) || 150;
            const isSecondFloor = chkFloors.checked;
            const floors = isSecondFloor ? 2 : 1;
            
            
            let shouldAutoCalcWin = true;
            if (app.state.winManual) {
                if (app.state.winManualArea === area && app.state.winManualFloors === floors) {
                    shouldAutoCalcWin = false;
                } else {
                    app.state.winManual = false;
                }
            }
            if (shouldAutoCalcWin) {
                const recommendedWin = calculateRecommendedWindows(area, isSecondFloor);
                updateWindowsValue(recommendedWin);
            }

            
            if (!app.state.detailedRooms || !app.state.showDetailedRoomsPanel) {
                const tpArea = (app.state.tp1 || 0) + (app.state.tp2 || 0);
                let shouldAutoCalcZones = true;
                if (app.state.zonesManual) {
                    if (app.state.zonesManualArea === area && 
                        app.state.zonesManualTpArea === tpArea && 
                        app.state.zonesManualFloors === floors) {
                        shouldAutoCalcZones = false;
                    } else {
                        app.state.zonesManual = false;
                    }
                }
                if (shouldAutoCalcZones) {
                    const recommendedRooms = calculateRecommendedRooms(tpArea, isSecondFloor);
                    updateThermostatsValue(recommendedRooms);
                }
            }
        }

        
        inpArea.addEventListener('input', handleAutoCalculation);
        chkFloors.addEventListener('change', handleAutoCalculation);
        if (chkDetailedRooms) {
            chkDetailedRooms.addEventListener('change', handleAutoCalculation);
        }
        const chkDetailedRoomsToggle = document.getElementById('chk_detailed_rooms_toggle');
        if (chkDetailedRoomsToggle) {
            chkDetailedRoomsToggle.addEventListener('change', handleAutoCalculation);
        }

        
        const inpTp1 = document.getElementById('inp_tp1');
        const inpTp2 = document.getElementById('inp_tp2');
        if (inpTp1) inpTp1.addEventListener('input', handleAutoCalculation);
        if (inpTp2) inpTp2.addEventListener('input', handleAutoCalculation);

        
        document.addEventListener('click', (e) => {
            if (e.target.closest('#sys_tp') || e.target.closest('.cool-tab') || e.target.closest('.tab')) {
                setTimeout(handleAutoCalculation, 100);
            }
        });

        
        setTimeout(handleAutoCalculation, 1000);
    });
})();
