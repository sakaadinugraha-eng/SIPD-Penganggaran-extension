function toIntBool(val, def){
	if(val === undefined || val === null){
		return def;
	}
	if(typeof val === 'boolean'){
		return val ? 1 : 0;
	}
	return val;
}

function singkron_skpd_ke_lokal(tampil_renja){
	if(tampil_renja && typeof data_unit != 'undefined'){
		jQuery('#table_skpd tbody tr').map(function(i, b){
			var td = jQuery(b).find('td');
			var id_skpd = td.find('ul.dropdown-menu li').eq(0).find('a').attr('onclick').split("'")[1];
			id_skpd = id_skpd.split("'")[0];
			if(td.eq(1).find('a').length == 0){
				td.eq(1).append(' <a class="btn btn-sm btn-info" target="_blank" href="'+data_unit[id_skpd]+'?key='+get_key()+'&rkpd=1">Print RENJA</a>');
			}
		});
		return;
	}
	if(confirm('Apakah anda yakin melakukan ini? data lama akan diupdate dengan data terbaru.')){
		show_loading();
		if(!_token){ _token = {}; }
		if(!_token.daerah_id){ _token.daerah_id = config.id_daerah || 86; }
		get_all_skpd({
			page: 1,
			per_page: 100,
			data: []
		})
		.then(function(all_unit){
			var listSkpd = (all_unit && Array.isArray(all_unit.data)) ? all_unit.data : [];
			if(listSkpd.length === 0){
				hide_loading();
				return alert('Data SKPD kosong atau gagal diambil!');
			}

			var total = listSkpd.length;
			var allMapped = [];
			var batchSize = 5;
			var batches = [];
			for(var idx = 0; idx < total; idx += batchSize){
				batches.push(listSkpd.slice(idx, idx + batchSize));
			}

			batches.reduce(function(seq, batch, batchIdx){
				return seq.then(function(){
					var doneCount = Math.min((batchIdx + 1) * batchSize, total);
					pesan_loading('Ambil detail SKPD ' + doneCount + '/' + total + '...');
					return Promise.all(batch.map(function(b){
						var idsetupunit = (b.setup_unit == 1) ? b.id_skpd : 0;
						var idskpd = b.id_skpd;
						var tahun = b.tahun || _token.tahun;
						var iddaerah = b.id_daerah || _token.daerah_id;
						var kode_opd2 = (b.kode_skpd || '').split('.');

						return get_detil_skpd({
							idskpd: idskpd,
							tahun: tahun,
							iddaerah: iddaerah
						})
						.then(function(data){
							var d = (data && data.data)
								? (Array.isArray(data.data) ? (data.data[0] || {}) : data.data)
								: ((data && data.item) ? data.item : (data || {}));
							var data_unit = {
								id_skpd : b.id_skpd,
								is_skpd : toIntBool(b.is_skpd, 0),
								kode_skpd : b.kode_skpd || d.kode_skpd || '',
								mapping : b.mapping !== undefined ? b.mapping : toIntBool(b.mapping_wilayah, 0),
								kunci_skpd : toIntBool(b.kunci_skpd, 0),
								nama_skpd : b.nama_skpd || d.nama_skpd || '',
								posisi : b.posisi || '',
								setupunit : b.setup_unit !== undefined ? b.setup_unit : (b.id_skpd == (d.id_unit || b.id_skpd) ? 1 : 0),
								status : b.status || '',
								id_setup_unit : idsetupunit || d.id_unit || 0,
								bidur_1 : d.id_bidang_urusan_1 || 0,
								bidur_2 : d.id_bidang_urusan_2 || 0,
								bidur_3 : d.id_bidang_urusan_3 || 0,
								id_kecamatan : d.id_kecamatan !== undefined ? d.id_kecamatan : (b.id_kecamatan || 0),
								nama_kecamatan : b.nama_kecamatan || '',
								id_strategi : d.id_strategi || 0,
								id_unit : d.id_unit || b.id_skpd,
								is_dpa_khusus : toIntBool(d.is_dpa_khusus, 0),
								ispendapatan : toIntBool(d.is_pendapatan, 0),
								is_pembiayaan : toIntBool(d.is_pembiayaan, 0),
								is_ppkd : d.is_ppkd !== undefined ? toIntBool(d.is_ppkd, 0) : toIntBool(d.is_pembiayaan, 0),
								isskpd : d.is_skpd !== undefined ? toIntBool(d.is_skpd, 0) : toIntBool(b.is_skpd, 0),
								kode_skpd_1 : kode_opd2[6] || '',
								kode_skpd_2 : kode_opd2[7] || '',
								kodeunit : d.kode_unit || d.kode_skpd || b.kode_skpd || '',
								komisi : d.komisi || '',
								namabendahara : d.nama_bendahara || '',
								namakepala : d.nama_kepala || '',
								namaunit : d.nama_skpd || b.nama_skpd || '',
								nama_induk : d.nama_induk || '',
								nipbendahara : d.nip_bendahara || '',
								nipkepala : d.nip_kepala || '',
								pangkatkepala : d.pangkat_kepala || '',
								kepala_saja : toIntBool(d.kepala_saja, 0),
								set_input : d.set_input !== undefined ? d.set_input : 1,
								statuskepala : d.status_kepala || '',
								idinduk : d.id_skpd || b.id_skpd
							};
							allMapped.push(data_unit);
						})
						.catch(function(e){
							console.error('get_detil_skpd error for id_skpd=' + idskpd, e);
						});
					}));
				});
			}, Promise.resolve())
			.then(function(){
				pesan_loading('Simpan ' + allMapped.length + ' data Master Profil SKPD ke DB Lokal!');
				var opsi = { 
					action: 'singkron_unit',
					type: 'ri',
					tahun_anggaran: _token.tahun,
					api_key: config.api_key,
					data_unit : allMapped						
				};
				var data = {
					message:{
						type: "get-url",
						content: {
							url: config.url_server_lokal,
							type: 'post',
							data: opsi,
							return: true
						}
					}
				};
				chrome.runtime.sendMessage(data, function(response) {
					console.log('responeMessage', response);
				});
			})
			.catch(function(err){
				console.log('err', err);
				alert('Ada kesalahan sistem!');
				hide_loading();
			});
		})
		.catch(function(err){
			console.log('err', err);
			alert('Gagal mengambil daftar SKPD!');
			hide_loading();
		});
	}
}

function get_all_skpd(opsi){
	return new Promise(function(resolve, reject){
		opsi = opsi || {};
		var limit = opsi.per_page || 100;
		var allRawItems = Array.isArray(opsi.data) ? opsi.data.slice() : [];
		var tokenPromise = (typeof getFreshSipdToken === 'function')
			? getFreshSipdToken()
			: Promise.resolve((typeof _token !== 'undefined' && _token && _token.token) ? _token.token : '');

		tokenPromise.then(function(token){
			function fetchSkpdPage(curPage){
				pesan_loading('Get master SKPD halaman ' + curPage + ' (terambil: ' + allRawItems.length + ')...');
				var apiUrl = 'https://sipd.kemendagri.go.id/penganggaran/v1/perangkat-daerah?page=' + curPage + '&limit=' + limit;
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
						fetchSkpdPage(curPage + 1);
					}else{
						opsi.data = allRawItems;
						resolve(opsi);
					}
				})
				.catch(function(err){
					console.error('get_all_skpd error:', err);
					reject(err);
				});
			}

			fetchSkpdPage(opsi.page || 1);
		}).catch(function(err){
			console.error('get_all_skpd token error:', err);
			reject(err);
		});
	});
}

function get_detil_skpd(opsi){
	return new Promise(function(resolve, reject){
		var tokenPromise = (typeof getFreshSipdToken === 'function')
			? getFreshSipdToken()
			: Promise.resolve((typeof _token !== 'undefined' && _token && _token.token) ? _token.token : '');

		tokenPromise.then(function(token){
			var apiUrl = 'https://sipd.kemendagri.go.id/penganggaran/v1/perangkat-daerah/' + opsi.idskpd;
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
			.then(function(data){
				resolve(data);
			})
			.catch(function(err){
				reject(err);
			});
		}).catch(function(err){
			reject(err);
		});
	});
}

function edit_skpd_ce(){
	var set_anggaran = 0;
	if(jQuery('#input_anggaran_ce').is(':checked')){
		set_anggaran = 1;
	}
	var nama_unit = jQuery('#skpd').val();
	var kode_unit = jQuery('#kode_unit').val();
	var nama_skpd = jQuery('#nama_skpd').val();
	var nip_kepala = jQuery('#nip_kepala').val();
	var nama_kepala = jQuery('#nama_kepala').val();
	var pangkat_kepala = jQuery('#pangkat_kepala').val();
	var status_kepala = jQuery('#status_kepala').val();
	var url = window.location.href.split('/');
	var id_daerah = url.pop();
	var tahun_anggaran = url.pop();
	var id_sub_skpd =  url.pop();
	if(confirm('Apakah anda yakin melakukan ini? data lama dengan id_skpd='+id_sub_skpd+' akan diupdate dengan data terbaru.')){
		show_loading();
		get_detil_skpd({
			idskpd: id_sub_skpd,
			tahun: tahun_anggaran,
			iddaerah: id_daerah
		})
		.then(function(detail_skpd){
			if(detail_skpd.data && detail_skpd.data[0]){
				var opsi_update = {
					id_skpd: detail_skpd.data[0].id_unit,
					kode_unit: kode_unit,
					nama_skpd: nama_skpd,
					nip_kepala: nip_kepala,
					nama_kepala: nama_kepala,
					pangkat_kepala: pangkat_kepala,
					status_kepala: status_kepala,
					input_anggaran: set_anggaran,
					id_user_log: id_daerah,
					id_daerah_log: id_daerah,
					id_unit_skpd: id_sub_skpd,
					id_daerah: id_daerah,
					tahun: tahun_anggaran,
					kode_skpd_old: detail_skpd.data[0].kode_skpd,
					nip_kepala_old: detail_skpd.data[0].nip_kepala
				};
				console.log('opsi_update', opsi_update);
				relayAjaxApiKey({
					url: config.sipd_url+'api/master/skpd/update_unit_skpd',
					type: 'POST',
					dataType: 'json',
					data: formData(opsi_update),
		          	success: function(data){
						alert('Sukses update SKPD denga id_skpd='+id_sub_skpd);
						hide_loading();
		          	}
		        });
			}else{
				alert('SKPD dengan id='+id_sub_skpd+' tidak ditemukan!');
				hide_loading();
			}
		});
	}
}