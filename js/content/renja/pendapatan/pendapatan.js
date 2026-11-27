/**
 * Sinkronisasi Data Pendapatan Daerah SIPD RI ke SIPD Local
 */
function singkron_pendapatan_lokal() {
    if (!confirm('Apakah anda yakin ingin melakukan sinkronisasi data Pendapatan Daerah ke DB Lokal?')) {
        return;
    }

    show_loading();
    pesan_loading('Memeriksa autentikasi SIPD RI...');

    var tokenPromise = (typeof getFreshSipdToken === 'function')
        ? getFreshSipdToken()
        : Promise.resolve((typeof _token !== 'undefined' && _token && _token.token) ? _token.token : '');

    tokenPromise.then(function(token) {
        if (!token) {
            hide_loading();
            return alert('Gagal mendapatkan token autentikasi SIPD RI! Silakan refresh halaman.');
        }

        var tahun = (typeof _token !== 'undefined' && _token && _token.tahun) ? _token.tahun : 2027;

        // Cek apakah sedang berada di halaman detail SKPD tertentu: /pendapatan/detail/{id_skpd}
        var detailMatch = window.location.pathname.match(/\/pendapatan\/detail\/(\d+)/);
        var targetSingleIdSkpd = detailMatch ? detailMatch[1] : null;

        // 1. Ambil daftar semua SKPD
        pesan_loading('Mengambil daftar Perangkat Daerah pendapatan...');
        getAllSkpdPendapatan(token)
            .then(function(skpdList) {
                if (!skpdList || skpdList.length === 0) {
                    hide_loading();
                    return alert('Daftar Perangkat Daerah kosong atau tidak dapat diakses!');
                }

                // 2. Simpan master daftar SKPD ke DB Lokal agar muncul lengkap (termasuk yang 0 rekening)
                pesan_loading('Menyimpan daftar ' + skpdList.length + ' Perangkat Daerah ke DB Lokal...');
                var skpdPayload = {
                    message: {
                        type: "get-url",
                        content: {
                            url: config.url_server_lokal,
                            type: 'post',
                            data: {
                                action: 'singkron_pendapatan',
                                type: 'ri',
                                tahun_anggaran: tahun,
                                api_key: config.api_key,
                                reset_skpd: true,
                                skpd: skpdList
                            },
                            return: false
                        }
                    }
                };
                chrome.runtime.sendMessage(skpdPayload, function(res) {
                    console.log('Sync master SKPD response:', res);
                });

                var filteredSkpd = skpdList;
                if (targetSingleIdSkpd) {
                    var matchSkpd = skpdList.filter(function(s) {
                        return String(s.id_skpd) === String(targetSingleIdSkpd);
                    });
                    if (matchSkpd.length > 0) {
                        filteredSkpd = matchSkpd;
                    }
                } else {
                    // Filter hanya SKPD yang memiliki rekening (jumlah_rekening > 0 atau total != 0)
                    filteredSkpd = skpdList.filter(function(s) {
                        var jml = parseInt(s.jumlah_rekening, 10) || 0;
                        var tot = parseFloat(s.total) || 0;
                        return jml > 0 || tot > 0;
                    });
                }

                if (filteredSkpd.length === 0) {
                    hide_loading();
                    return alert('Tidak ditemukan Perangkat Daerah yang memiliki data rekening pendapatan.');
                }

                pesan_loading('Ditemukan ' + filteredSkpd.length + ' SKPD dengan data pendapatan. Memulai sinkronisasi rekening...');

                var grandTotalRekening = 0;
                var grandTotalNilai = 0;

                // Sync berurutan per SKPD
                syncSkpdSequence(filteredSkpd, 0, token, tahun, function(successCount, totalRekening, totalNilai) {
                    hide_loading();
                    alert('Sukses sinkronisasi data Pendapatan!\n'
                        + 'Total SKPD diproses: ' + successCount + ' SKPD\n'
                        + 'Total Rekening tersimpan: ' + totalRekening + ' item\n'
                        + 'Total Nilai: Rp ' + Number(totalNilai).toLocaleString('id-ID'));
                });
            })
            .catch(function(err) {
                console.error('Error getAllSkpdPendapatan:', err);
                hide_loading();
                alert('Gagal mengambil data SKPD pendapatan: ' + (err.message || err));
            });
    }).catch(function(err) {
        console.error('Error tokenPromise:', err);
        hide_loading();
        alert('Gagal autentikasi token: ' + (err.message || err));
    });
}

/**
 * Ambil seluruh daftar SKPD pendapatan (handle paginasi)
 */
function getAllSkpdPendapatan(token) {
    return new Promise(function(resolve, reject) {
        var allSkpd = [];
        var limit = 100;

        function fetchPage(page) {
            pesan_loading('Mengambil Perangkat Daerah halaman ' + page + ' (terambil: ' + allSkpd.length + ')...');
            var url = 'https://sipd.kemendagri.go.id/penganggaran/v1/pendapatan/perangkat-daerah?page=' + page + '&limit=' + limit;

            fetch(url, {
                method: 'GET',
                headers: {
                    'Authorization': 'Bearer ' + token,
                    'Accept': 'application/json, text/plain, */*'
                },
                credentials: 'include'
            })
            .then(function(res) {
                if (!res.ok) {
                    throw new Error('HTTP ' + res.status + ' ' + res.statusText);
                }
                return res.json();
            })
            .then(function(resJson) {
                var items = resJson.items || resJson.data || [];
                allSkpd = allSkpd.concat(items);

                var meta = resJson.meta || {};
                var totalPages = meta.total_pages || meta.last_page || 0;
                var hasMore = totalPages ? (page < totalPages && items.length > 0) : (items.length >= limit);

                if (hasMore) {
                    fetchPage(page + 1);
                } else {
                    resolve(allSkpd);
                }
            })
            .catch(function(err) {
                reject(err);
            });
        }

        fetchPage(1);
    });
}

/**
 * Ambil seluruh rekening pendapatan milik 1 SKPD
 */
function getRekeningSkpdPendapatan(token, idSkpd) {
    return new Promise(function(resolve, reject) {
        var allRekening = [];
        var limit = 100;

        function fetchRekPage(page) {
            var url = 'https://sipd.kemendagri.go.id/penganggaran/v1/pendapatan/perangkat-daerah/' + idSkpd + '/rekening?page=' + page + '&limit=' + limit;

            fetch(url, {
                method: 'GET',
                headers: {
                    'Authorization': 'Bearer ' + token,
                    'Accept': 'application/json, text/plain, */*'
                },
                credentials: 'include'
            })
            .then(function(res) {
                if (!res.ok) {
                    throw new Error('HTTP ' + res.status + ' ' + res.statusText);
                }
                return res.json();
            })
            .then(function(resJson) {
                var items = resJson.items || resJson.data || [];
                allRekening = allRekening.concat(items);

                var meta = resJson.meta || {};
                var totalPages = meta.total_pages || meta.last_page || 0;
                var hasMore = totalPages ? (page < totalPages && items.length > 0) : (items.length >= limit);

                if (hasMore) {
                    fetchRekPage(page + 1);
                } else {
                    resolve(allRekening);
                }
            })
            .catch(function(err) {
                reject(err);
            });
        }

        fetchRekPage(1);
    });
}

/**
 * Rekursif sync per SKPD secara berurutan
 */
function syncSkpdSequence(skpdList, index, token, tahun, onComplete, accumulatedRekening, accumulatedNilai) {
    if (typeof accumulatedRekening === 'undefined') accumulatedRekening = 0;
    if (typeof accumulatedNilai === 'undefined') accumulatedNilai = 0;

    if (index >= skpdList.length) {
        return onComplete(index, accumulatedRekening, accumulatedNilai);
    }

    var skpd = skpdList[index];
    var progressText = '[' + (index + 1) + '/' + skpdList.length + '] ' + (skpd.nama_skpd || skpd.kode_skpd);
    pesan_loading('Mengambil rekening ' + progressText + '...');

    getRekeningSkpdPendapatan(token, skpd.id_skpd)
        .then(function(rekeningList) {
            if (!rekeningList || rekeningList.length === 0) {
                // Lanjut ke SKPD berikutnya
                return syncSkpdSequence(skpdList, index + 1, token, tahun, onComplete, accumulatedRekening, accumulatedNilai);
            }

            pesan_loading('Menyimpan ' + rekeningList.length + ' rekening ' + progressText + ' ke DB Lokal...');

            var mappedData = rekeningList.map(function(rek) {
                var total = parseFloat(rek.total) || 0;
                var nilaimurni = parseFloat(rek.nilaimurni) || total;

                return {
                    id_pendapatan: rek.id || rek.id_pendapatan,
                    id_skpd: skpd.id_skpd,
                    kode_skpd: skpd.kode_skpd || '',
                    nama_skpd: skpd.nama_skpd || '',
                    id_akun: rek.id_akun || null,
                    kode_akun: rek.kode_akun || '',
                    nama_akun: rek.nama_akun || '',
                    uraian: rek.uraian || '',
                    keterangan: rek.keterangan || '',
                    total: total,
                    nilaimurni: nilaimurni,
                    volume: rek.volume || '',
                    satuan: rek.satuan || '',
                    koefisien: rek.koefisien || '',
                    is_locked: rek.is_locked ? 1 : 0,
                    tahun_anggaran: tahun
                };
            });

            var subTotalNilai = mappedData.reduce(function(acc, item) {
                return acc + (item.total || 0);
            }, 0);

            var payload = {
                message: {
                    type: "get-url",
                    content: {
                        url: config.url_server_lokal,
                        type: 'post',
                        data: {
                            action: 'singkron_pendapatan',
                            type: 'ri',
                            tahun_anggaran: tahun,
                            api_key: config.api_key,
                            id_skpd: skpd.id_skpd,
                            reset: (index === 0) ? true : false,
                            pendapatan: mappedData
                        },
                        return: false
                    }
                }
            };

            chrome.runtime.sendMessage(payload, function(response) {
                console.log('Sinkron pendapatan SKPD ' + skpd.nama_skpd + ' response:', response);
            });

            // Beri jeda kecil agar request stabil
            setTimeout(function() {
                syncSkpdSequence(
                    skpdList,
                    index + 1,
                    token,
                    tahun,
                    onComplete,
                    accumulatedRekening + mappedData.length,
                    accumulatedNilai + subTotalNilai
                );
            }, 400);
        })
        .catch(function(err) {
            console.error('Error sync rekening SKPD ' + skpd.nama_skpd + ':', err);
            // Tetap lanjut ke SKPD berikutnya jika 1 SKPD gagal
            setTimeout(function() {
                syncSkpdSequence(skpdList, index + 1, token, tahun, onComplete, accumulatedRekening, accumulatedNilai);
            }, 400);
        });
}
