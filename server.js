// ============================================================
//  server.js - Main Express Server
//  Emergency Hospital Room Simulator Backend
// ============================================================

const express = require('express');
const cors    = require('cors');
const db      = require('./db');

const app  = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());                        // Allow frontend to call backend
app.use(express.json());               // Parse JSON request bodies
// app.use(express.static('../frontend')); // Serve frontend files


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
        this.heap = []; // Internal array that stores the heap
    }

    // Convert priority string to numeric value for comparison
    getPriorityValue(priority) {
        const map = { 'High': 3, 'Medium': 2, 'Low': 1 };
        return map[priority] || 0;
    }

    // --------------------------------------------------------
    //  INSERT (Enqueue) - Add a new patient
    //  1. Push patient to end of array
    //  2. Bubble UP: swap with parent if priority is higher
    // --------------------------------------------------------
    insert(patient) {
        this.heap.push(patient);           // Step 1: add at end
        this._bubbleUp(this.heap.length - 1); // Step 2: fix heap upward
    }

    _bubbleUp(index) {
        while (index > 0) {
            const parentIndex = Math.floor((index - 1) / 2);

            // If current patient has HIGHER priority than parent → swap
            if (this.getPriorityValue(this.heap[index].priority) >
                this.getPriorityValue(this.heap[parentIndex].priority)) {

                // Swap current with parent
                [this.heap[index], this.heap[parentIndex]] =
                [this.heap[parentIndex], this.heap[index]];

                index = parentIndex; // Move up and continue checking
            } else {
                break; // Heap property satisfied, stop
            }
        }
    }

    // --------------------------------------------------------
    //  EXTRACT MAX (Dequeue) - Remove highest priority patient
    //  1. Root (index 0) is always the highest priority
    //  2. Replace root with last element
    //  3. Bubble DOWN: swap with larger child until heap is valid
    // --------------------------------------------------------
    extractMax() {
        if (this.heap.length === 0) return null;

        const maxPatient = this.heap[0]; // The highest priority patient

        const last = this.heap.pop();    // Remove last element
        if (this.heap.length > 0) {
            this.heap[0] = last;         // Put last element at root
            this._bubbleDown(0);         // Fix heap downward
        }

        return maxPatient;
    }

    _bubbleDown(index) {
        const length = this.heap.length;

        while (true) {
            const left  = 2 * index + 1; // Left child index
            const right = 2 * index + 2; // Right child index
            let largest = index;         // Assume current is largest

            // Check if left child has higher priority
            if (left < length &&
                this.getPriorityValue(this.heap[left].priority) >
                this.getPriorityValue(this.heap[largest].priority)) {
                largest = left;
            }

            // Check if right child has higher priority
            if (right < length &&
                this.getPriorityValue(this.heap[right].priority) >
                this.getPriorityValue(this.heap[largest].priority)) {
                largest = right;
            }

            // If a child has higher priority → swap and continue
            if (largest !== index) {
                [this.heap[index], this.heap[largest]] =
                [this.heap[largest], this.heap[index]];
                index = largest;
            } else {
                break; // Heap property satisfied, stop
            }
        }
    }

    // --------------------------------------------------------
    //  PEEK - See highest priority patient without removing
    // --------------------------------------------------------
    peek() {
        return this.heap.length > 0 ? this.heap[0] : null;
    }

    // --------------------------------------------------------
    //  BUILD HEAP from an existing array (used when loading from DB)
    //  Heapify all non-leaf nodes from bottom to top
    // --------------------------------------------------------
    buildFromArray(arr) {
        this.heap = [...arr];
        // Start from last non-leaf node and bubble down each
        for (let i = Math.floor(this.heap.length / 2) - 1; i >= 0; i--) {
            this._bubbleDown(i);
        }
    }

    // Return heap as sorted array (highest priority first) for display
    getSortedArray() {
        // Create a copy, extract max repeatedly to get sorted order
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
//  API ROUTES
// ============================================================

// ── 1. POST /addPatient ─────────────────────────────────────
//  Adds a new patient to the waiting queue (DB + heap logic)
// ──────────────────────────────────────────────────────────
app.post('/addPatient', async (req, res) => {
    try {
        const { name, age, problem, priority } = req.body;

        // Basic validation
        if (!name || !age || !problem || !priority) {
            return res.status(400).json({ error: 'All fields are required.' });
        }

        if (!['High', 'Medium', 'Low'].includes(priority)) {
            return res.status(400).json({ error: 'Priority must be High, Medium, or Low.' });
        }

        // Insert patient into the database
        const [result] = await db.execute(
            'INSERT INTO patients_queue (name, age, problem, priority) VALUES (?, ?, ?, ?)',
            [name, age, problem, priority]
        );

        res.status(201).json({
            message: `Patient "${name}" added to the queue successfully!`,
            patientId: result.insertId
        });

    } catch (err) {
        console.error('Error in /addPatient:', err);
        res.status(500).json({ error: 'Server error while adding patient.' });
    }
});


// ── 2. GET /patients ────────────────────────────────────────
//  Returns all waiting patients sorted by priority using heap
// ──────────────────────────────────────────────────────────
app.get('/patients', async (req, res) => {
    try {
        // Fetch all patients from DB
        const [rows] = await db.execute('SELECT * FROM patients_queue');

        if (rows.length === 0) {
            return res.json({ patients: [], message: 'No patients in queue.' });
        }

        // Load into our Priority Queue and return sorted order
        const pq = new PriorityQueue();
        pq.buildFromArray(rows);

        const sortedPatients = pq.getSortedArray();

        res.json({
            patients: sortedPatients,
            total: sortedPatients.length
        });

    } catch (err) {
        console.error('Error in /patients:', err);
        res.status(500).json({ error: 'Server error while fetching patients.' });
    }
});


// ── 3. DELETE /treatPatient ─────────────────────────────────
//  Treats (removes) the highest-priority patient from queue
// ──────────────────────────────────────────────────────────
app.delete('/treatPatient', async (req, res) => {
    try {
        // Fetch all patients from DB to rebuild heap
        const [rows] = await db.execute('SELECT * FROM patients_queue');

        if (rows.length === 0) {
            return res.status(404).json({ error: 'No patients in the queue!' });
        }

        // Build heap and extract highest priority patient
        const pq = new PriorityQueue();
        pq.buildFromArray(rows);
        const patientToTreat = pq.extractMax(); // Get the most critical patient

        if (!patientToTreat) {
            return res.status(404).json({ error: 'No patients to treat.' });
        }

        // Remove that patient from the database queue
        await db.execute('DELETE FROM patients_queue WHERE id = ?', [patientToTreat.id]);

        // Add them to the treated_patients history table
        await db.execute(
            'INSERT INTO treated_patients (name, age, problem, priority) VALUES (?, ?, ?, ?)',
            [patientToTreat.name, patientToTreat.age, patientToTreat.problem, patientToTreat.priority]
        );

        res.json({
            message: `Patient "${patientToTreat.name}" has been treated successfully!`,
            treatedPatient: patientToTreat
        });

    } catch (err) {
        console.error('Error in /treatPatient:', err);
        res.status(500).json({ error: 'Server error while treating patient.' });
    }
});


// ── 4. GET /history ─────────────────────────────────────────
//  Returns all treated patients (history), newest first
// ──────────────────────────────────────────────────────────
app.get('/history', async (req, res) => {
    try {
        const [rows] = await db.execute(
            'SELECT * FROM treated_patients ORDER BY treated_time DESC'
        );

        res.json({
            history: rows,
            total: rows.length
        });

    } catch (err) {
        console.error('Error in /history:', err);
        res.status(500).json({ error: 'Server error while fetching history.' });
    }
});


// ── 5. GET /heapState ───────────────────────────────────────
//  Debug route: shows internal heap array state (for learning)
// ──────────────────────────────────────────────────────────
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

app.get('/', (req, res) => {
    res.send("Backend is running 🚀");
});

// Start the server
app.listen(PORT, () => {
    console.log(`\n🏥  Hospital ER Simulator running at http://localhost:${PORT}`);
    console.log(`📋  API endpoints ready:`);
    console.log(`    POST   /addPatient`);
    console.log(`    GET    /patients`);
    console.log(`    DELETE /treatPatient`);
    console.log(`    GET    /history`);
    console.log(`    GET    /heapState  (debug)\n`);
});