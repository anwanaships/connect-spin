// Connect Spin — Connect Four with a board that rotates 90° at random
// intervals (25–60s). After each rotation, gravity reapplies — pieces
// settle to the new bottom. Rotations can create or destroy four-in-a-rows.

(() => {
    "use strict";

    // ── Config ───────────────────────────────────────────────────────
    const COLS = 7;
    const ROWS = 6;
    const RED = "red";
    const YELLOW = "yellow";
    const ROTATION_MIN_MS = 25 * 1000;
    const ROTATION_MAX_MS = 60 * 1000;
    const ROTATION_ANIM_MS = 1100;  // must match --rot-duration in styles.css

    // ── State ────────────────────────────────────────────────────────
    const state = {
        grid: makeEmptyGrid(),
        turn: RED,
        winner: null,                 // null | "red" | "yellow" | "draw"
        winningCells: [],             // [[r, c], ...] highlighted on win
        rotations: 0,
        nextRotationAt: 0,            // epoch ms
        rotationTimerId: null,
        countdownIntervalId: null,
        locked: false,                // true during rotation animation
    };

    // ── DOM refs ─────────────────────────────────────────────────────
    const boardEl = document.getElementById("board");
    const turnDot = document.getElementById("turnDot");
    const turnText = document.getElementById("turnText");
    const countdown = document.getElementById("rotationCountdown");
    const newGameBtn = document.getElementById("newGameBtn");
    const playAgainBtn = document.getElementById("playAgainBtn");
    const winOverlay = document.getElementById("winOverlay");
    const winTitle = document.getElementById("winTitle");
    const winSub = document.getElementById("winSub");
    const winRotations = document.getElementById("winRotations");

    // ── Helpers ──────────────────────────────────────────────────────
    function makeEmptyGrid() {
        return Array.from({ length: ROWS }, () => Array(COLS).fill(null));
    }

    function randInt(min, max) {
        return Math.floor(Math.random() * (max - min + 1)) + min;
    }

    function applyGravity(grid) {
        // Pieces fall to the bottom of each column. Non-null values stack
        // at the bottom; nulls fill the top.
        for (let c = 0; c < COLS; c++) {
            const stack = [];
            for (let r = 0; r < ROWS; r++) {
                if (grid[r][c] !== null) stack.push(grid[r][c]);
            }
            for (let r = 0; r < ROWS; r++) {
                grid[r][c] = r < ROWS - stack.length ? null : stack[r - (ROWS - stack.length)];
            }
        }
        return grid;
    }

    function rotate90CW(grid) {
        // (r, c) → (c, ROWS - 1 - r) on a grid that becomes COLS × ROWS.
        // For simplicity (and because COLS != ROWS), we rotate then trim/pad
        // to keep the original board shape — visually it's still ROWS × COLS.
        // Concretely: the new grid keeps ROWS × COLS but the *content* is
        // rotated. We map old-coordinates to new-coordinates by:
        //   new[r][c] = old[ROWS - 1 - mapped_row][mapped_col]
        // where mapping comes from a true rotation but then we squish onto
        // the same grid shape — which is what makes this fun and chaotic.
        //
        // We rotate the SQUARE intersection (min(ROWS, COLS) × min(ROWS, COLS))
        // centered on the board. Pieces outside the square get carried via
        // gravity. Simpler implementation: rotate the visible array CW,
        // then reapply gravity.
        const size = Math.max(ROWS, COLS);
        const padded = Array.from({ length: size }, () => Array(size).fill(null));
        // Center the existing board in the padded square so rotation
        // around the center is intuitive.
        const rowOff = Math.floor((size - ROWS) / 2);
        const colOff = Math.floor((size - COLS) / 2);
        for (let r = 0; r < ROWS; r++) {
            for (let c = 0; c < COLS; c++) {
                padded[r + rowOff][c + colOff] = grid[r][c];
            }
        }
        // Rotate the padded square 90° CW: rotated[c][size-1-r] = padded[r][c]
        const rotated = Array.from({ length: size }, () => Array(size).fill(null));
        for (let r = 0; r < size; r++) {
            for (let c = 0; c < size; c++) {
                rotated[c][size - 1 - r] = padded[r][c];
            }
        }
        // After rotation, the original ROWS×COLS window is now offset by
        // (colOff, rowOff) — pull it back out.
        const result = makeEmptyGrid();
        for (let r = 0; r < ROWS; r++) {
            for (let c = 0; c < COLS; c++) {
                result[r][c] = rotated[r + colOff][c + rowOff] ?? null;
            }
        }
        applyGravity(result);
        return result;
    }

    function checkWinForColor(grid, color) {
        // Look for any 4-in-a-row of `color`. Return list of cells if found,
        // else null.
        const dirs = [[0, 1], [1, 0], [1, 1], [1, -1]];
        for (let r = 0; r < ROWS; r++) {
            for (let c = 0; c < COLS; c++) {
                if (grid[r][c] !== color) continue;
                for (const [dr, dc] of dirs) {
                    const line = [];
                    for (let k = 0; k < 4; k++) {
                        const rr = r + dr * k, cc = c + dc * k;
                        if (rr < 0 || rr >= ROWS || cc < 0 || cc >= COLS) break;
                        if (grid[rr][cc] !== color) break;
                        line.push([rr, cc]);
                    }
                    if (line.length === 4) return line;
                }
            }
        }
        return null;
    }

    function checkGameOver() {
        const redWin = checkWinForColor(state.grid, RED);
        const yelWin = checkWinForColor(state.grid, YELLOW);
        if (redWin && yelWin) {
            state.winner = "draw";
            state.winningCells = [...redWin, ...yelWin];
        } else if (redWin) {
            state.winner = RED;
            state.winningCells = redWin;
        } else if (yelWin) {
            state.winner = YELLOW;
            state.winningCells = yelWin;
        } else if (state.grid.every(row => row.every(cell => cell !== null))) {
            state.winner = "draw";
            state.winningCells = [];
        }
    }

    function findLandingRow(col) {
        for (let r = ROWS - 1; r >= 0; r--) {
            if (state.grid[r][col] === null) return r;
        }
        return -1;
    }

    // ── Rendering ────────────────────────────────────────────────────
    function render() {
        boardEl.innerHTML = "";
        const winSet = new Set(state.winningCells.map(([r, c]) => `${r},${c}`));
        for (let r = 0; r < ROWS; r++) {
            for (let c = 0; c < COLS; c++) {
                const slot = document.createElement("div");
                slot.className = "slot";
                slot.dataset.col = c;
                slot.dataset.row = r;
                const v = state.grid[r][c];
                if (v) {
                    const p = document.createElement("div");
                    p.className = `piece piece--${v}` + (winSet.has(`${r},${c}`) ? " is-winner" : "");
                    slot.appendChild(p);
                }
                boardEl.appendChild(slot);
            }
        }
        boardEl.classList.toggle("is-locked", state.locked || !!state.winner);

        // Turn indicator
        turnDot.className = `dot dot--${state.turn}`;
        turnText.textContent = state.winner
            ? (state.winner === "draw" ? "Game over — draw" : `${cap(state.winner)} wins!`)
            : `${cap(state.turn)}'s turn`;
    }

    function cap(s) {
        return s.charAt(0).toUpperCase() + s.slice(1);
    }

    // ── Move handling ────────────────────────────────────────────────
    function dropPiece(col) {
        if (state.winner || state.locked) return;
        const row = findLandingRow(col);
        if (row < 0) return;   // column full
        state.grid[row][col] = state.turn;
        checkGameOver();
        if (state.winner) {
            stopRotationTimer();
            render();
            showWinOverlay();
            return;
        }
        state.turn = state.turn === RED ? YELLOW : RED;
        render();
    }

    function onBoardClick(e) {
        const slot = e.target.closest(".slot");
        if (!slot) return;
        const col = Number(slot.dataset.col);
        dropPiece(col);
    }

    function onBoardMouseOver(e) {
        if (state.winner || state.locked) return;
        const slot = e.target.closest(".slot");
        if (!slot) return;
        const col = Number(slot.dataset.col);
        clearPreview();
        const row = findLandingRow(col);
        if (row < 0) return;
        const target = boardEl.children[row * COLS + col];
        if (target && !target.querySelector(".piece")) {
            target.classList.add("slot--hover-preview", `preview--${state.turn}`);
        }
    }

    function clearPreview() {
        for (const el of boardEl.querySelectorAll(".slot--hover-preview")) {
            el.classList.remove("slot--hover-preview", "preview--red", "preview--yellow");
        }
    }

    // ── Rotation ─────────────────────────────────────────────────────
    function scheduleNextRotation() {
        const delay = randInt(ROTATION_MIN_MS, ROTATION_MAX_MS);
        state.nextRotationAt = Date.now() + delay;
        state.rotationTimerId = setTimeout(triggerRotation, delay);
        startCountdown();
    }

    function startCountdown() {
        if (state.countdownIntervalId) clearInterval(state.countdownIntervalId);
        const tick = () => {
            if (state.winner) {
                countdown.textContent = "—";
                clearInterval(state.countdownIntervalId);
                return;
            }
            const remaining = Math.max(0, Math.ceil((state.nextRotationAt - Date.now()) / 1000));
            countdown.textContent = String(remaining);
            countdown.classList.toggle("is-warning", remaining <= 5);
        };
        tick();
        state.countdownIntervalId = setInterval(tick, 250);
    }

    function stopRotationTimer() {
        if (state.rotationTimerId) clearTimeout(state.rotationTimerId);
        if (state.countdownIntervalId) clearInterval(state.countdownIntervalId);
        state.rotationTimerId = null;
        state.countdownIntervalId = null;
        countdown.textContent = "—";
        countdown.classList.remove("is-warning");
    }

    function showToast(msg) {
        let el = document.querySelector(".toast");
        if (!el) {
            el = document.createElement("div");
            el.className = "toast";
            document.body.appendChild(el);
        }
        el.textContent = msg;
        // Reflow so the transition retriggers cleanly
        void el.offsetWidth;
        el.classList.add("is-show");
        setTimeout(() => el.classList.remove("is-show"), 2200);
    }

    function triggerRotation() {
        if (state.winner) return;
        state.locked = true;
        state.rotations += 1;
        showToast(`🌀 Rotation #${state.rotations}`);
        boardEl.classList.add("is-rotating-cw");

        // Mid-rotation: mutate the logical grid + reapply gravity.
        setTimeout(() => {
            state.grid = rotate90CW(state.grid);
            checkGameOver();
        }, ROTATION_ANIM_MS / 2);

        // End of rotation: reset transform, re-render based on new state.
        setTimeout(() => {
            boardEl.style.transition = "none";
            boardEl.classList.remove("is-rotating-cw");
            // Force reflow so the no-transition reset commits before the
            // next paint, then restore the transition for future rotations.
            void boardEl.offsetWidth;
            boardEl.style.transition = "";

            state.locked = false;
            render();
            if (state.winner) {
                stopRotationTimer();
                showWinOverlay();
            } else {
                scheduleNextRotation();
            }
        }, ROTATION_ANIM_MS);
    }

    // ── Win overlay ──────────────────────────────────────────────────
    function showWinOverlay() {
        if (state.winner === "draw") {
            winTitle.textContent = "Draw";
            winSub.innerHTML = state.winningCells.length
                ? `Rotation chaos — both colors landed four-in-a-row simultaneously.`
                : `Board full, no four-in-a-row.`;
        } else {
            winTitle.textContent = `${cap(state.winner)} wins`;
            winSub.innerHTML = `Connected four after <span id="winRotations">${state.rotations}</span> rotation${state.rotations === 1 ? "" : "s"}.`;
        }
        winOverlay.hidden = false;
    }

    function hideWinOverlay() {
        winOverlay.hidden = true;
    }

    // ── Lifecycle ────────────────────────────────────────────────────
    function newGame() {
        stopRotationTimer();
        state.grid = makeEmptyGrid();
        state.turn = RED;
        state.winner = null;
        state.winningCells = [];
        state.rotations = 0;
        state.locked = false;
        hideWinOverlay();
        render();
        scheduleNextRotation();
    }

    // ── Wire up ──────────────────────────────────────────────────────
    boardEl.addEventListener("click", onBoardClick);
    boardEl.addEventListener("mouseover", onBoardMouseOver);
    boardEl.addEventListener("mouseleave", clearPreview);
    newGameBtn.addEventListener("click", newGame);
    playAgainBtn.addEventListener("click", newGame);

    newGame();
})();
