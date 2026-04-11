// ============================================================
//  server.js - Main Express Server
//  Emergency Hospital Room Simulator Backend
// ============================================================

const express  = require('express');
const cors     = require('cors');
const bcrypt   = require('bcryptjs');
const db       = require('./db');

const app  = express();
const PORT = 3000;

// Middleware
app.use(cors());                        // Allow frontend to call backend
app.use(express.json());               // Parse JSON request bodies
app.use(express.static('../frontend')); // Serve frontend files


// ============================================================
//  SERVER-SIDE REGEX VALIDATORS  (mirror of frontend auth.js)
// ============================================================

const REGEX = {
    email:    /^[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}$/,
    username: /^[a-zA-Z][a-zA-Z0-9_]{3,19}$/,
    passMin:  /.{8,}/,
    passUp:   /[A-Z]/,
    passLow:  /[a-z]/,
    passNum:  /[0-9]/,
    passSym:  /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?`~]/,
};

function validateSignupInput(email, username, password) {
    if (!email || !username || !password)
        return 'All fields are required.';
    if (!REGEX.email.test(email))
        return 'Invalid email address format.';
    if (!REGEX.username.test(username))
        return 'Username must be 4-20 chars, start with a letter, and contain only letters, digits, or underscores.';
    if (!REGEX.passMin.test(password))
        return 'Password must be at least 8 characters.';
    if (!REGEX.passUp.test(password))
        return 'Password must include at least one uppercase letter.';
    if (!REGEX.passLow.test(password))
        return 'Password must include at least one lowercase letter.';
    if (!REGEX.passNum.test(password))
        return 'Password must include at least one number.';
    if (!REGEX.passSym.test(password))
        return 'Password must include at least one special character.';
    return null; // null = no error
}


// ============================================================
//  DSA: PRIORITY QUEUE IMPLEMENTATION (Max-Heap based)
//
//  Priority mapping:  High = 3  |  Medium = 2  |  Low = 1
//
//  A Max-Heap always keeps the HIGHEST priority patient
//  at the root (index 0), so treat() always picks the
//  most critical patient first.
//
//  Heap rules:
//    - Parent index of i  →  Math.floor((i - 1) / 2)
//    - Left child of i    →  2 * i + 1
//    - Right child of i   →  2 * i + 2
// ============================================================

class PriorityQueue {

    constructor() {
        this.heap = [];
    }

    getPriorityValue(priority) {
        const map = { 'High': 3, 'Medium': 2, 'Low': 1 };
        return map[priority] || 0;
    }

    // ── INSERT (Enqueue) ───────────────────────────────────
    insert(patient) {
        this.heap.push(patient);
        this._bubbleUp(this.heap.length - 1);
    }

    _bubbleUp(index) {
        while (index > 0) {
            const parentIndex = Math.floor((index - 1) / 2);
            if (this.getPriorityValue(this.heap[index].priority) >
                this.getPriorityValue(this.heap[parentIndex].priority)) {
                [this.heap[index], this.heap[parentIndex]] =
                [this.heap[parentIndex], this.heap[index]];
                index = parentIndex;
            } else {
                break;
            }
        }
    }

    // ── EXTRACT MAX (Dequeue) ──────────────────────────────
    extractMax() {
        if (this.heap.length === 0) return null;
        const maxPatient = this.heap[0];
        const last = this.heap.pop();
        if (this.heap.length > 0) {
            this.heap[0] = last;
            this._bubbleDown(0);
        }
        return maxPatient;
    }

    _bubbleDown(index) {
        const length = this.heap.length;
        while (true) {
            const left  = 2 * index + 1;
            const right = 2 * index + 2;
            let largest = index;

            if (left < length &&
                this.getPriorityValue(this.heap[left].priority) >
                this.getPriorityValue(this.heap[largest].priority)) {
                largest = left;
            }
            if (right < length &&
                this.getPriorityValue(this.heap[right].priority) >
                this.getPriorityValue(this.heap[largest].priority)) {
                largest = right;
            }
            if (largest !== index) {
                [this.heap[index], this.heap[largest]] =
                [this.heap[largest], this.heap[index]];
                index = largest;
            } else {
                break;
            }
        }
    }

    peek() {
        return this.heap.length > 0 ? this.heap[0] : null;
    }

    buildFromArray(arr) {
        this.heap = [...arr];
        for (let i = Math.floor(this.heap.length / 2) - 1; i >= 0; i--) {
            this._bubbleDown(i);
        }
    }

    getSortedArray() {
        const tempQueue = new PriorityQueue();
        tempQueue.buildFromArray(this.heap);
        const sorted = [];
        while (tempQueue.heap.length > 0) {
            sorted.push(tempQueue.extractMax());
        }
        return sorted;
    }

    size() {
        return this.heap.length;
    }
}


// ============================================================
//  AUTH ROUTES
// ============================================================

// ── POST /signup ─────────────────────────────────────────────
//  Create a new user account
// ────────────────────────────────────────────────────────────
app.post('/signup', async (req, res) => {
    try {
        const { email, username, password } = req.body;

        // Server-side validation (mirrors frontend regex exactly)
        const validationError = validateSignupInput(email, username, password);
        if (validationError) {
            return res.status(400).json({ error: validationError });
        }

        // Check if email already exists
        const [emailRows] = await db.execute(
            'SELECT id FROM users WHERE email = ?', [email.toLowerCase()]
        );
        if (emailRows.length > 0) {
            return res.status(409).json({ error: 'An account with this email already exists.' });
        }

        // Check if username already exists (case-insensitive)
        const [userRows] = await db.execute(
            'SELECT id FROM users WHERE LOWER(username) = LOWER(?)', [username]
        );
        if (userRows.length > 0) {
            return res.status(409).json({ error: 'This username is already taken. Please choose another.' });
        }

        // Hash the password with bcrypt (salt rounds = 10)
        const hashedPassword = await bcrypt.hash(password, 10);

        // Insert new user
        await db.execute(
            'INSERT INTO users (email, username, password_hash) VALUES (?, ?, ?)',
            [email.toLowerCase(), username, hashedPassword]
        );

        res.status(201).json({ message: 'Account created successfully!' });

    } catch (err) {
        console.error('Error in /signup:', err);
        res.status(500).json({ error: 'Server error during signup. Please try again.' });
    }
});


// ── POST /login ──────────────────────────────────────────────
//  Authenticate a user with username + password
// ────────────────────────────────────────────────────────────
app.post('/login', async (req, res) => {
    try {
        const { username, password } = req.body;

        // Basic presence check
        if (!username || !password) {
            return res.status(400).json({ error: 'Username and password are required.' });
        }

        // Username format validation
        if (!REGEX.username.test(username)) {
            return res.status(400).json({ error: 'Invalid username format.' });
        }

        // Minimum password length check (full strength not required on login)
        if (password.length < 8) {
            return res.status(400).json({ error: 'Password must be at least 8 characters.' });
        }

        // Find user by username (case-insensitive)
        const [rows] = await db.execute(
            'SELECT id, username, password_hash FROM users WHERE LOWER(username) = LOWER(?)',
            [username]
        );

        if (rows.length === 0) {
            // Generic message — don't reveal whether username exists
            return res.status(401).json({ error: 'Invalid username or password.' });
        }

        const user = rows[0];

        // Compare submitted password against stored hash
        const passwordMatch = await bcrypt.compare(password, user.password_hash);
        if (!passwordMatch) {
            return res.status(401).json({ error: 'Invalid username or password.' });
        }

        // Success — return the username so the frontend can show it
        res.json({
            message:  `Welcome back, ${user.username}!`,
            username: user.username
        });

    } catch (err) {
        console.error('Error in /login:', err);
        res.status(500).json({ error: 'Server error during login. Please try again.' });
    }
});


// ============================================================
//  EXISTING ER SIMULATOR ROUTES  (unchanged)
// ============================================================

// ── 1. POST /addPatient ─────────────────────────────────────
app.post('/addPatient', async (req, res) => {
    try {
        const { name, age, problem, priority } = req.body;

        if (!name || !age || !problem || !priority) {
            return res.status(400).json({ error: 'All fields are required.' });
        }
        if (!['High', 'Medium', 'Low'].includes(priority)) {
            return res.status(400).json({ error: 'Priority must be High, Medium, or Low.' });
        }

        const [result] = await db.execute(
            'INSERT INTO patients_queue (name, age, problem, priority) VALUES (?, ?, ?, ?)',
            [name, age, problem, priority]
        );

        res.status(201).json({
            message:   `Patient "${name}" added to the queue successfully!`,
            patientId: result.insertId
        });

    } catch (err) {
        console.error('Error in /addPatient:', err);
        res.status(500).json({ error: 'Server error while adding patient.' });
    }
});


// ── 2. GET /patients ────────────────────────────────────────
app.get('/patients', async (req, res) => {
    try {
        const [rows] = await db.execute('SELECT * FROM patients_queue');

        if (rows.length === 0) {
            return res.json({ patients: [], message: 'No patients in queue.' });
        }

        const pq = new PriorityQueue();
        pq.buildFromArray(rows);
        const sortedPatients = pq.getSortedArray();

        res.json({ patients: sortedPatients, total: sortedPatients.length });

    } catch (err) {
        console.error('Error in /patients:', err);
        res.status(500).json({ error: 'Server error while fetching patients.' });
    }
});


// ── 3. DELETE /treatPatient ─────────────────────────────────
app.delete('/treatPatient', async (req, res) => {
    try {
        const [rows] = await db.execute('SELECT * FROM patients_queue');

        if (rows.length === 0) {
            return res.status(404).json({ error: 'No patients in the queue!' });
        }

        const pq = new PriorityQueue();
        pq.buildFromArray(rows);
        const patientToTreat = pq.extractMax();

        if (!patientToTreat) {
            return res.status(404).json({ error: 'No patients to treat.' });
        }

        await db.execute('DELETE FROM patients_queue WHERE id = ?', [patientToTreat.id]);
        await db.execute(
            'INSERT INTO treated_patients (name, age, problem, priority) VALUES (?, ?, ?, ?)',
            [patientToTreat.name, patientToTreat.age, patientToTreat.problem, patientToTreat.priority]
        );

        res.json({
            message:        `Patient "${patientToTreat.name}" has been treated successfully!`,
            treatedPatient: patientToTreat
        });

    } catch (err) {
        console.error('Error in /treatPatient:', err);
        res.status(500).json({ error: 'Server error while treating patient.' });
    }
});


// ── 4. GET /history ─────────────────────────────────────────
app.get('/history', async (req, res) => {
    try {
        const [rows] = await db.execute(
            'SELECT * FROM treated_patients ORDER BY treated_time DESC'
        );
        res.json({ history: rows, total: rows.length });

    } catch (err) {
        console.error('Error in /history:', err);
        res.status(500).json({ error: 'Server error while fetching history.' });
    }
});


// ── 5. GET /heapState ───────────────────────────────────────
app.get('/heapState', async (req, res) => {
    try {
        const [rows] = await db.execute('SELECT * FROM patients_queue');
        const pq = new PriorityQueue();
        pq.buildFromArray(rows);

        res.json({
            heapArray:   pq.heap.map(p => `${p.name} (${p.priority})`),
            heapSize:    pq.size(),
            nextToTreat: pq.peek() ? `${pq.peek().name} (${pq.peek().priority})` : 'None'
        });
    } catch (err) {
        res.status(500).json({ error: 'Error fetching heap state.' });
    }
});


// Start the server
app.listen(PORT, () => {
    console.log(`\n🏥  Hospital ER Simulator running at http://localhost:${PORT}`);
    console.log(`📋  API endpoints ready:`);
    console.log(`    POST   /signup`);
    console.log(`    POST   /login`);
    console.log(`    POST   /addPatient`);
    console.log(`    GET    /patients`);
    console.log(`    DELETE /treatPatient`);
    console.log(`    GET    /history`);
    console.log(`    GET    /heapState  (debug)\n`);
});