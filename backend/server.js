// Import package
require("dotenv").config();
const express = require("express");
const mysql = require("mysql2/promise");
const cors = require("cors");
const app = express();
const PORT = 3000;
app.use(cors());
app.use(express.json());
const dbPool = mysql.createPool({
  host: process.env.DB_HOST, // Membaca 'localhost' dari .env
  user: process.env.DB_USER, // Membaca 'root' dari .env
  password: process.env.DB_PASSWORD, // Membaca '' (kosong) dari .env
  database: process.env.DB_DATABASE, // Membaca 'db_absensi_sekolah' dari .env
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
});

// === API UNTUK ENTITAS DASAR (GURU, KELAS, MAPEL) ===
// (Endpoint GET untuk /api/kelas, /api/matapelajaran, /api/guru, dll. bisa ditambahkan di sini)
// Untuk singkatnya, kita fokus pada yang baru dan yang diubah.
app.get("/api/masterdata", async (req, res) => {
  try {
    const [kelas, guru, mata_pelajaran] = await Promise.all([
      dbPool.query("SELECT id, nama_kelas FROM kelas ORDER BY nama_kelas"),
      dbPool.query("SELECT id, nama_guru FROM guru ORDER BY nama_guru"),
      dbPool.query(
        "SELECT id, nama_mapel FROM mata_pelajaran ORDER BY nama_mapel"
      ),
    ]);
    res.json({
      kelas: kelas[0],
      guru: guru[0],
      mata_pelajaran: mata_pelajaran[0],
    });
  } catch (error) {
    res.status(500).json({ message: "Gagal mengambil master data" });
  }
});

// === API UTAMA ===

// Endpoint "Super" diperbarui untuk mengambil absensi guru juga
app.get("/api/absensi/kontekstual", async (req, res) => {
  const { kelasId, tanggal } = req.query;
  if (!kelasId || !tanggal)
    return res.status(400).json({ message: "kelasId dan tanggal dibutuhkan" });

  const hari = new Date(tanggal).toLocaleDateString("id-ID", {
    weekday: "long",
  });

  try {
    const jadwalQuery = `
            SELECT j.id, j.jam_ke, m.nama_mapel, g.nama_guru 
            FROM jadwal j 
            JOIN mata_pelajaran m ON j.mata_pelajaran_id = m.id 
            JOIN guru g ON j.guru_id = g.id 
            WHERE j.kelas_id = ? AND j.hari = ? 
            ORDER BY j.jam_ke`;

    const [jadwalResult] = await dbPool.query(jadwalQuery, [kelasId, hari]);

    // Jika tidak ada jadwal, langsung kirim respons kosong
    if (jadwalResult.length === 0) {
      return res.json({
        jadwal: [],
        siswa: [],
        absensiSiswa: [],
        absensiGuru: [],
      });
    }

    const jadwalIds = jadwalResult.map((j) => j.id);

    const [siswa, absensiSiswa, absensiGuru] = await Promise.all([
      dbPool.query(
        "SELECT id, nisn, nama_lengkap FROM siswa WHERE kelas_id = ?",
        [kelasId]
      ),
      dbPool.query(
        "SELECT siswa_id, jadwal_id, status FROM absensi WHERE tanggal = ? AND jadwal_id IN (?)",
        [tanggal, jadwalIds]
      ),
      dbPool.query(
        "SELECT jadwal_id, status, keterangan FROM absensi_guru WHERE tanggal = ? AND jadwal_id IN (?)",
        [tanggal, jadwalIds]
      ),
    ]);

    res.json({
      jadwal: jadwalResult,
      siswa: siswa[0],
      absensiSiswa: absensiSiswa[0],
      absensiGuru: absensiGuru[0],
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Error mengambil data absensi" });
  }
});

// Endpoint untuk MENYIMPAN JADWAL HARIAN (BARU)
app.post("/api/jadwal/harian", async (req, res) => {
  const { kelasId, hari, entries } = req.body;
  // entries: [{ mata_pelajaran_id, guru_id, durasi_jam }]

  const connection = await dbPool.getConnection();
  try {
    await connection.beginTransaction();

    let jamCounter = 1;
    for (const entry of entries) {
      for (let i = 0; i < entry.durasi_jam; i++) {
        const query =
          "INSERT INTO jadwal (kelas_id, hari, jam_ke, mata_pelajaran_id, guru_id) VALUES (?, ?, ?, ?, ?)";
        await connection.query(query, [
          kelasId,
          hari,
          jamCounter,
          entry.mata_pelajaran_id,
          entry.guru_id,
        ]);
        jamCounter++;
      }
    }

    await connection.commit();
    res.status(201).json({ message: "Jadwal berhasil dibuat" });
  } catch (error) {
    await connection.rollback();
    console.error(error);
    res.status(500).json({ message: "Gagal membuat jadwal" });
  } finally {
    connection.release();
  }
});

// Endpoint untuk menyimpan absensi SISWA (tidak berubah)
app.post("/api/absensi/siswa", async (req, res) => {
  /* ... kode sama persis seperti sebelumnya ... */
});

// Endpoint untuk menyimpan absensi GURU (BARU)
app.post("/api/absensi/guru", async (req, res) => {
  const absensiData = req.body; // Array of { jadwal_id, tanggal, status, keterangan }

  const connection = await dbPool.getConnection();
  try {
    await connection.beginTransaction();
    const query = `
            INSERT INTO absensi_guru (jadwal_id, tanggal, status, keterangan) VALUES (?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE status = VALUES(status), keterangan = VALUES(keterangan);
        `;

    for (const data of absensiData) {
      if (data.status === "Hadir") {
        await connection.query(
          "DELETE FROM absensi_guru WHERE jadwal_id = ? AND tanggal = ?",
          [data.jadwal_id, data.tanggal]
        );
      } else {
        await connection.query(query, [
          data.jadwal_id,
          data.tanggal,
          data.status,
          data.keterangan || null,
        ]);
      }
    }

    await connection.commit();
    res.status(201).json({ message: "Absensi guru berhasil disimpan" });
  } catch (error) {
    await connection.rollback();
    console.error(error);
    res.status(500).json({ message: "Gagal menyimpan absensi guru" });
  } finally {
    connection.release();
  }
});

app.listen(PORT, () =>
  console.log(`Backend server berjalan di http://localhost:${PORT}`)
);
