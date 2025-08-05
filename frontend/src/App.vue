<template>
  <div id="app-container">
    <header>
      <h1>Aplikasi Absensi Kontekstual</h1>
      <p>Manajemen Jadwal, Absensi Siswa & Guru</p>
    </header>

    <!-- KONTROL UTAMA -->
    <div class="main-controls">
      <div class="filter-controls">
        <div class="control-group">
          <label for="kelas">Pilih Kelas:</label>
          <select id="kelas" v-model="selectedKelas" @change="fetchData">
            <option disabled value="">-- Pilih Kelas --</option>
            <option v-for="k in masterData.kelas" :key="k.id" :value="k.id">{{ k.nama_kelas }}</option>
          </select>
        </div>
        <div class="control-group">
          <label for="tanggal">Pilih Tanggal:</label>
          <input type="date" id="tanggal" v-model="selectedTanggal" @change="fetchData" />
        </div>
      </div>
    </div>
    
    <div v-if="isLoading" class="loading">Memuat data...</div>

    <!-- STATE 1: FORM PEMBUATAN JADWAL -->
    <div v-if="!isLoading && showJadwalForm" class="schedule-creator">
      <h3>Buat Jadwal untuk Kelas {{ selectedKelasNama }} - Hari {{ selectedHari }}</h3>
      <p>Jadwal ini akan digunakan sebagai template untuk setiap hari {{ selectedHari }} berikutnya.</p>
      <div v-for="(entry, index) in newJadwalEntries" :key="index" class="schedule-entry-row">
        <select v-model="entry.mata_pelajaran_id" title="Mata Pelajaran">
          <option disabled value="">Pilih Mapel</option>
          <option v-for="m in masterData.mata_pelajaran" :key="m.id" :value="m.id">{{ m.nama_mapel }}</option>
        </select>
        <select v-model="entry.guru_id" title="Guru Pengampu">
          <option disabled value="">Pilih Guru</option>
          <option v-for="g in masterData.guru" :key="g.id" :value="g.id">{{ g.nama_guru }}</option>
        </select>
        <input type="number" v-model.number="entry.durasi_jam" min="1" placeholder="Durasi (Jam)" title="Durasi Jam">
        <button @click="removeJadwalEntry(index)" class="delete-btn" title="Hapus Baris">-</button>
      </div>
      <button @click="addJadwalEntry" class="add-btn" title="Tambah Baris">+</button>
      <button @click="saveJadwalHarian" class="save-button">Simpan Jadwal</button>
    </div>

    <!-- STATE 2: MATRIKS ABSENSI -->
    <div v-if="!isLoading && !showJadwalForm && jadwal.length > 0" class="attendance-section">
       <div class="table-container">
        <table>
          <thead>
            <tr>
              <th class="sticky-col">Siswa</th>
              <th v-for="j in jadwal" :key="j.id" class="jam-header">
                Jam ke-{{ j.jam_ke }} <br />
                <span>{{ j.nama_mapel }}</span><br>
                <small>({{ j.nama_guru }})</small>
                <!-- ABSENSI GURU DI SINI -->
                <div class="teacher-status" @click="openTeacherStatusMenu(j.id, $event)" :class="getTeacherStatusClass(j.id)">
                  {{ getTeacherStatusText(j.id) }}
                </div>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="s in siswa" :key="s.id">
              <td class="sticky-col student-name"><b>{{ s.nama_lengkap }}</b></td>
              <td v-for="j in jadwal" :key="j.id" class="status-cell">
                <div @click="openStudentStatusMenu(s.id, j.id, $event)" class="status-badge" :class="getStudentStatusClass(s.id, j.id)">
                  {{ getStudentStatusText(s.id, j.id) }}
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <button @click="saveAllChanges" class="save-button" :disabled="!isDirty">Simpan Semua Perubahan</button>
    </div>

    <!-- Menu Status Siswa -->
    <div v-if="studentMenu.visible" class="status-menu" :style="{ top: studentMenu.y + 'px', left: studentMenu.x + 'px' }">
      <div v-for="status in studentPossibleStatus" :key="status.value" @click="setStudentStatus(status.value)">{{ status.text }}</div>
    </div>
    <!-- Menu Status Guru -->
    <div v-if="teacherMenu.visible" class="status-menu" :style="{ top: teacherMenu.y + 'px', left: teacherMenu.x + 'px' }">
      <div v-for="status in teacherPossibleStatus" :key="status.value" @click="setTeacherStatus(status.value)">{{ status.text }}</div>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted, computed } from 'vue';
import axios from 'axios';

const API_URL = 'http://localhost:3000/api';

// --- State Management ---
const masterData = ref({ kelas: [], guru: [], mata_pelajaran: [] });
const selectedKelas = ref('');
const selectedTanggal = ref(new Date().toISOString().slice(0, 10));

const siswa = ref([]);
const jadwal = ref([]);
const absensiSiswa = ref([]);
const absensiGuru = ref([]);

const studentChanges = ref({});
const teacherChanges = ref({});

const isLoading = ref(false);
const showJadwalForm = ref(false);
const newJadwalEntries = ref([]);

const studentMenu = ref({ visible: false, x: 0, y: 0, currentSiswaId: null, currentJadwalId: null });
const teacherMenu = ref({ visible: false, x: 0, y: 0, currentJadwalId: null });

const studentPossibleStatus = [ { value: 'Hadir', text: 'Hadir' }, { value: 'Sakit', text: 'Sakit' }, { value: 'Izin', text: 'Izin' }, { value: 'Alfa', text: 'Alfa' }, { value: 'Terlambat', text: 'Terlambat' } ];
const teacherPossibleStatus = [ { value: 'Hadir', text: 'Hadir' }, { value: 'Tidak Hadir', text: 'Tidak Hadir' }, { value: 'Digantikan', text: 'Digantikan' } ];

// --- Computed Properties ---
const selectedHari = computed(() => {
  if (!selectedTanggal.value) return '';
  const date = new Date(selectedTanggal.value + 'T00:00:00'); // Ensure correct timezone handling
  return date.toLocaleDateString('id-ID', { weekday: 'long' });
});
const selectedKelasNama = computed(() => masterData.value.kelas.find(k => k.id === selectedKelas.value)?.nama_kelas || '' );
const isDirty = computed(() => Object.keys(studentChanges.value).length > 0 || Object.keys(teacherChanges.value).length > 0);

// --- API & Data Fetching Methods ---
const fetchMasterData = async () => {
  try {
    const response = await axios.get(`${API_URL}/masterdata`);
    masterData.value = response.data;
  } catch (error) { console.error("Gagal mengambil master data:", error); }
};

const fetchData = async () => {
  if (!selectedKelas.value || !selectedTanggal.value) return;
  isLoading.value = true;
  showJadwalForm.value = false;
  studentChanges.value = {};
  teacherChanges.value = {};

  try {
    const res = await axios.get(`${API_URL}/absensi/kontekstual`, { params: { kelasId: selectedKelas.value, tanggal: selectedTanggal.value } });
    if (res.data.jadwal.length === 0) {
      showJadwalForm.value = true;
      buildJadwalForm();
    } else {
      jadwal.value = res.data.jadwal;
      siswa.value = res.data.siswa;
      absensiSiswa.value = res.data.absensiSiswa;
      absensiGuru.value = res.data.absensiGuru;
    }
  } catch (error) { 
    console.error("Gagal mengambil data kontekstual:", error); 
    alert('Gagal memuat data. Periksa koneksi ke server backend.');
  } 
  finally { isLoading.value = false; }
};

// --- Jadwal Creator Methods ---
const buildJadwalForm = () => {
  newJadwalEntries.value = [{ mata_pelajaran_id: '', guru_id: '', durasi_jam: 1 }];
};
const addJadwalEntry = () => {
  newJadwalEntries.value.push({ mata_pelajaran_id: '', guru_id: '', durasi_jam: 1 });
};
const removeJadwalEntry = (index) => {
  newJadwalEntries.value.splice(index, 1);
};
const saveJadwalHarian = async () => {
  const payload = {
    kelasId: selectedKelas.value,
    hari: selectedHari.value,
    entries: newJadwalEntries.value.filter(e => e.mata_pelajaran_id && e.guru_id && e.durasi_jam > 0)
  };
  if (payload.entries.length === 0) return alert('Isi data jadwal dengan lengkap (Mapel, Guru, Durasi).');
  
  try {
    await axios.post(`${API_URL}/jadwal/harian`, payload);
    alert('Jadwal berhasil disimpan!');
    showJadwalForm.value = false;
    await fetchData();
  } catch (error) { alert('Gagal menyimpan jadwal.'); }
};

// --- Student Attendance Methods ---
const getStudentStatus = (siswaId, jadwalId) => studentChanges.value[`${siswaId}-${jadwalId}`] || absensiSiswa.value.find(a => a.siswa_id === siswaId && a.jadwal_id === jadwalId)?.status || 'Hadir';
const getStudentStatusText = (siswaId, jadwalId) => { const s = getStudentStatus(siswaId, jadwalId); return s === 'Hadir' ? '+' : s.charAt(0); };
const getStudentStatusClass = (siswaId, jadwalId) => `status-${getStudentStatus(siswaId, jadwalId).toLowerCase()}`;
const openStudentStatusMenu = (siswaId, jadwalId, event) => {
  event.stopPropagation();
  studentMenu.value = { visible: true, x: event.clientX, y: event.clientY, currentSiswaId: siswaId, currentJadwalId: jadwalId };
  window.addEventListener('click', closeAllMenus, { once: true });
};
const setStudentStatus = (status) => {
  const { currentSiswaId, currentJadwalId } = studentMenu.value;
  studentChanges.value[`${currentSiswaId}-${currentJadwalId}`] = status;
};

// --- Teacher Attendance Methods ---
const getTeacherStatus = (jadwalId) => teacherChanges.value[jadwalId]?.status || absensiGuru.value.find(a => a.jadwal_id === jadwalId)?.status || 'Hadir';
const getTeacherStatusText = (jadwalId) => getTeacherStatus(jadwalId);
const getTeacherStatusClass = (jadwalId) => `teacher-status-${getTeacherStatus(jadwalId).split(' ')[0].toLowerCase()}`;
const openTeacherStatusMenu = (jadwalId, event) => {
  event.stopPropagation();
  teacherMenu.value = { visible: true, x: event.clientX, y: event.clientY, currentJadwalId: jadwalId };
  window.addEventListener('click', closeAllMenus, { once: true });
};
const setTeacherStatus = (status) => {
  const { currentJadwalId } = teacherMenu.value;
  let keterangan = teacherChanges.value[currentJadwalId]?.keterangan || null;
  if (status === 'Digantikan' || status === 'Tidak Hadir') {
    const defaultText = teacherChanges.value[currentJadwalId]?.keterangan || '';
    keterangan = prompt(`Mohon isi keterangan untuk status "${status}":`, defaultText);
  }
  teacherChanges.value[currentJadwalId] = { status, keterangan };
};

// --- General UI Methods ---
const closeAllMenus = () => {
  studentMenu.value.visible = false;
  teacherMenu.value.visible = false;
};

// --- Save & Lifecycle ---
const saveAllChanges = async () => {
  const studentPayload = Object.keys(studentChanges.value).map(key => {
    const [siswa_id, jadwal_id] = key.split('-');
    return { siswa_id: parseInt(siswa_id), jadwal_id: parseInt(jadwal_id), tanggal: selectedTanggal.value, status: studentChanges.value[key] };
  });

  const teacherPayload = Object.keys(teacherChanges.value).map(key => {
    return { jadwal_id: parseInt(key), tanggal: selectedTanggal.value, ...teacherChanges.value[key] };
  });

  try {
    const promises = [];
    if (studentPayload.length > 0) promises.push(axios.post(`${API_URL}/absensi/siswa`, studentPayload));
    if (teacherPayload.length > 0) promises.push(axios.post(`${API_URL}/absensi/guru`, teacherPayload));
    
    await Promise.all(promises);
    alert('Perubahan berhasil disimpan!');
    await fetchData(); // Refresh data dari server
  } catch (error) { 
    console.error("Gagal menyimpan perubahan:", error);
    alert('Gagal menyimpan perubahan.');
  }
};

onMounted(() => {
  fetchMasterData();
});

</script>

<style>
/* ... (SEMUA CSS DARI SEBELUMNYA TETAP DI SINI) ... */
body {
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen,
    Ubuntu, Cantarell, 'Open Sans', 'Helvetica Neue', sans-serif;
  background-color: #f4f7f6;
  color: #333;
}

#app-container {
  max-width: 95%;
  margin: 20px auto;
  padding: 20px;
  background-color: #fff;
  border-radius: 8px;
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.05);
}

header { text-align: center; margin-bottom: 20px; }
header h1 { margin: 0; color: #2c3e50; }
header p { margin: 5px 0 0; color: #7f8c8d; }

.main-controls { display: flex; justify-content: space-between; align-items: flex-end; margin-bottom: 20px; flex-wrap: wrap; }
.filter-controls { display: flex; gap: 20px; }
.control-group { display: flex; flex-direction: column; }
.control-group label { margin-bottom: 5px; font-weight: 600; font-size: 14px; }
.control-group select, .control-group input { padding: 8px 12px; border: 1px solid #ccc; border-radius: 4px; font-size: 16px; }

.loading { text-align: center; padding: 40px; color: #7f8c8d; font-size: 18px; }

.table-container { overflow-x: auto; max-height: 70vh; border: 1px solid #ddd; }
table { width: 100%; border-collapse: collapse; text-align: center; }
th, td { border: 1px solid #ddd; padding: 8px; min-width: 140px; }
th { background-color: #f2f2f2; font-size: 12px; }
th.jam-header span { font-weight: bold; color: #333; }
th.jam-header small { font-weight: normal; color: #555; font-size: 11px; display: block; margin-top: 2px; }
.sticky-col { position: sticky; left: 0; background-color: #fff; z-index: 1; width: 150px; min-width: 150px; max-width: 150px; text-align: left; }
th.sticky-col { z-index: 2; }
.student-name { font-weight: bold; }

.status-badge { width: 30px; height: 30px; border-radius: 50%; display: flex; align-items: center; justify-content: center; cursor: pointer; font-weight: bold; margin: auto; transition: transform 0.2s; }
.status-badge:hover { transform: scale(1.1); }
.status-hadir { background-color: #e0e0e0; color: #757575; }
.status-sakit { background-color: #ffeb3b; color: #333; }
.status-izin { background-color: #2196f3; color: white; }
.status-alfa { background-color: #f44336; color: white; }
.status-terlambat { background-color: #ff9800; color: white; }

.save-button { margin-top: 20px; padding: 12px 25px; font-size: 16px; font-weight: bold; color: white; background-color: #27ae60; border: none; border-radius: 4px; cursor: pointer; transition: background-color 0.2s; }
.save-button:hover { background-color: #229954; }
.save-button:disabled { background-color: #bdc3c7; cursor: not-allowed; }

.status-menu { position: fixed; background-color: white; border: 1px solid #ccc; box-shadow: 0 2px 5px rgba(0, 0, 0, 0.2); border-radius: 4px; z-index: 1000; cursor: pointer; }
.status-menu div { padding: 10px 15px; }
.status-menu div:hover { background-color: #f0f0f0; }

/* CSS Baru & Diperbarui */
.schedule-creator { padding: 20px; border: 1px dashed #ccc; border-radius: 8px; margin-top: 20px; background-color: #fafafa; }
.schedule-creator h3, .schedule-creator p { text-align: center; }
.schedule-creator p { font-size: 14px; color: #555; margin-bottom: 20px; }
.schedule-entry-row { display: flex; gap: 10px; margin-bottom: 10px; align-items: center; }
.schedule-entry-row select, .schedule-entry-row input { padding: 8px; border-radius: 4px; border: 1px solid #ccc; flex-grow: 1; }
.schedule-entry-row input[type="number"] { max-width: 120px; flex-grow: 0; }
.add-btn, .delete-btn { width: 36px; height: 36px; border-radius: 50%; border: none; cursor: pointer; font-size: 20px; flex-shrink: 0; line-height: 36px; }
.add-btn { background: #2ecc71; color: white; }
.delete-btn { background: #e74c3c; color: white; }
.schedule-creator .save-button { display: block; margin-left: auto; margin-right: auto; }

.teacher-status { margin: 5px auto 0; padding: 3px 8px; border-radius: 10px; font-size: 11px; cursor: pointer; border: 1px solid; font-weight: bold; max-width: 100px; }
.teacher-status-hadir { background-color: #d4edda; color: #155724; border-color: #c3e6cb; }
.teacher-status-tidak { background-color: #f8d7da; color: #721c24; border-color: #f5c6cb; }
.teacher-status-digantikan { background-color: #fff3cd; color: #856404; border-color: #ffeeba; }
</style>