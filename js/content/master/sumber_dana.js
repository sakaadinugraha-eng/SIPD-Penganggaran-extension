function singkron_sumber_dana_lokal() {
    if (confirm('Apakah anda yakin melakukan ini? data lama akan diupdate dengan data terbaru.')) {
        show_loading();
        get_sumber_dana_master()
        .then(function(data_dana){
            var items = Array.isArray(data_dana) ? data_dana : [];
            if(items.length === 0){
                hide_loading();
                return alert('Data Sumber Dana kosong atau gagal diambil!');
            }
            pesan_loading('Simpan ' + items.length + ' data Sumber Dana ke DB Lokal!');
            const tgl = new Date().toISOString().slice(0, 19).replace('T', ' ');
            var data_sumber_dana = {
                action: 'singkron_sumber_dana',
                type: 'ri',
				tahun_anggaran: _token.tahun,
                api_key: config.api_key,
                dana: {}
            };
            items.map(function (dana, i) {
                data_sumber_dana.dana[i] = {
                    created_at: tgl,
                    created_user: _token.daerah_id,
                    id_daerah: _token.daerah_id,
                    id_dana: dana.id_dana,
                    id_unik: dana.id_unik || dana.id_dana,
                    is_locked: dana.is_locked || 0,
                    kode_dana: dana.kode_dana || '',
                    nama_dana: dana.nama_dana || '',
                    set_input: dana.set_input !== undefined ? dana.set_input : (dana.punya_anak === false ? 1 : 0),
                    sumber_dana: dana.sumber_dana || '',
                    tahun: _token.tahun,
                    updated_at: dana.updated_at || tgl,
                    updated_user: _token.daerah_id
                };
            });
            var data = {
                message: {
                    type: "get-url",
                    content: {
                        url: config.url_server_lokal,
                        type: 'post',
                        data: data_sumber_dana,
                        return: true
                    }
                }
            };
            chrome.runtime.sendMessage(data, function (response) {
                console.log('responeMessage', response);
            });
        })
        .catch(function(err){
            console.error('singkron_sumber_dana_lokal error:', err);
            hide_loading();
        });
    }
}

function get_sumber_dana_master(){
    return new Promise(function(resolve, reject){
        if(typeof global_all_sumber_dana !== 'undefined' && Array.isArray(global_all_sumber_dana) && global_all_sumber_dana.length > 0){
            return resolve(global_all_sumber_dana);
        }
        var tokenPromise = (typeof getFreshSipdToken === 'function')
            ? getFreshSipdToken()
            : Promise.resolve((typeof _token !== 'undefined' && _token && _token.token) ? _token.token : '');

        tokenPromise.then(function(token){
            var allRawItems = [];
            var limit = 100;

            function fetchDanaPage(curPage){
                pesan_loading('Get master Sumber Dana halaman ' + curPage + ' (terambil: ' + allRawItems.length + ')...');
                var apiUrl = 'https://sipd.kemendagri.go.id/penganggaran/v1/referensi/sumber-dana?induk=*&page=' + curPage + '&limit=' + limit;
                fetch(apiUrl, {
                    method: 'GET',
                    headers: {
                        'Authorization': 'Bearer ' + token,
                        'Accept': 'application/json, text/plain, */*'
                    },
                    credentials: 'include'
                })
                .then(function(res){
                    if(!res.ok){
                        throw new Error('HTTP ' + res.status + ' ' + res.statusText);
                    }
                    return res.json();
                })
                .then(function(resp){
                    var rawItems = resp.items || resp.data || [];
                    allRawItems = allRawItems.concat(rawItems);
                    var meta = resp.meta || {};
                    var totalPages = meta.total_pages || meta.last_page || 0;
                    var hasMore = totalPages ? (curPage < totalPages && rawItems.length > 0) : (rawItems.length >= limit);
                    if(hasMore){
                        fetchDanaPage(curPage + 1);
                    }else{
                        window.global_all_sumber_dana = allRawItems;
                        resolve(window.global_all_sumber_dana);
                    }
                })
                .catch(function(err){
                    console.error('get_sumber_dana_master error:', err);
                    window.global_all_sumber_dana = [];
                    resolve([]);
                });
            }

            fetchDanaPage(1);
        }).catch(function(err){
            console.error('get_sumber_dana_master token error:', err);
            window.global_all_sumber_dana = [];
            resolve([]);
        });
    });
}