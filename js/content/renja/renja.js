function getFreshSipdToken(){
	return new Promise(function(resolve, reject){
		var stored = localStorage.getItem('sipd-jwt-token');
		if(stored && stored.length > 20){
			try {
				var payload = JSON.parse(atob(stored.split('.')[1]));
				if(payload.tahun && typeof _token !== 'undefined' && _token){
					_token.tahun = String(payload.tahun);
				}
				if(payload.exp && (payload.exp * 1000) > (Date.now() + 15000)){
					return resolve(stored);
				}
			} catch(e){
				return resolve(stored);
			}
		}

		// Ambil live token dari window jika ada
		if(typeof window._live_token === 'string' && window._live_token.length > 20){
			localStorage.setItem('sipd-jwt-token', window._live_token);
			return resolve(window._live_token);
		}

		// Ambil dari _token jika ada
		if(typeof _token !== 'undefined' && _token && typeof _token.token === 'string' && _token.token.length > 20){
			localStorage.setItem('sipd-jwt-token', _token.token);
			return resolve(_token.token);
		}

		// Dapatkan assignmentId untuk refresh token
		var assId = null;
		try {
			var sesi = JSON.parse(localStorage.getItem('sipd-pp.sesi') || localStorage.getItem('sipd-pp.sesi-tab') || '{}');
			assId = sesi.assignmentId || sesi.assignment_id || (_token ? (_token.assignmentId || _token.assignment_id) : null);
		} catch(e){}

		var reqBody = assId ? JSON.stringify({ assignmentId: assId, assignment_id: assId }) : '{}';
		console.log('Refreshing SIPD token with assignmentId:', assId);

		fetch('https://sipd.kemendagri.go.id/penganggaran/v1/auth/refresh', {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				'Accept': 'application/json'
			},
			credentials: 'include',
			body: reqBody
		})
		.then(function(res){
			return res.text().then(function(txt){
				try {
					return { ok: res.ok, status: res.status, data: JSON.parse(txt) };
				} catch(e){
					return { ok: false, status: res.status, data: null };
				}
			});
		})
		.then(function(result){
			if(result.ok && result.data){
				var data = result.data;
				var token = data.token || data.access_token || (data.data && (data.data.token || data.data.access_token));
				if(token){
					token = token.replace('Bearer ', '').trim();
					localStorage.setItem('sipd-jwt-token', token);
					if(typeof _token !== 'undefined' && _token){
						_token.token = token;
					}
					return resolve(token);
				}
			}
			if(stored) return resolve(stored);
			reject(new Error('Gagal mendapatkan token refresh'));
		})
		.catch(function(err){
			if(stored) return resolve(stored);
			reject(err);
		});
	});
}

function list_skpd_sub_bl(page=1){
	return new Promise(function(resolve, reject){
		if(!_token){ _token = {}; }
		if(!_token.tahun){ _token.tahun = "2027"; }
		if(!_token.daerah_id){ _token.daerah_id = config.id_daerah || 86; }
		if(!_token.user_id){ _token.user_id = _token.assignmentId || 1; }
		if(!_token.level_id){ _token.level_id = 2; }

		getFreshSipdToken()
		.then(function(token){
			var apiUrl = 'https://sipd.kemendagri.go.id/penganggaran/v1/belanja/perangkat-daerah?kind=budget&page='+page+'&limit=100';
			console.log('Sending list_skpd_sub_bl to:', apiUrl);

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
				console.log('list_skpd_sub_bl response:', resp);
				var rawItems = resp.items || resp.data || [];
				var meta = resp.meta || {};

				var mapped = [];
				rawItems.forEach(function(item){
					var obj = {
						id_skpd: item.id_skpd,
						id_unit: item.id_sub_skpd || item.id_skpd,
						kode_skpd: item.kode_skpd,
						nama_skpd: item.nama_skpd,
						pagu: +item.pagu || +item.pagu_indikatif || 0,
						batasan_pagu: +item.batasan_pagu || 0,
						pagu_indikatif: +item.pagu_indikatif || 0,
						total_rincian: item.total_rincian != null ? +item.total_rincian : (+item.pagu || +item.pagu_indikatif || 0),
						jumlah_sub_kegiatan: item.jumlah_sub_kegiatan || 0,
						kunci_skpd: item.kunci_skpd || 0,
						kunci_tambah_giat: item.kunci_tambah_giat || 0,
						tahun: _token.tahun || "2027",
						id_daerah: _token.daerah_id || 86,
						unit: item.unit || item.units || item.sub_unit || item.sub_skpd || item.children || []
					};
					mapped.push(obj);
				});

				var result = {
					data: mapped,
					recordsTotal: meta.total || mapped.length,
					meta: meta
				};

				return resolve(result);
			})
			.catch(function(err){
				console.error('list_skpd_sub_bl invalid response:', err);
				hide_loading();
				alert('Gagal mengambil data SKPD: ' + err.message);
				return reject(err);
			});
		})
		.catch(function(err){
			console.error('list_skpd_sub_bl token error:', err);
			hide_loading();
			alert('Gagal mendapatkan token autentikasi SIPD. Silakan refresh halaman.');
			return reject(err);
		});
	});
}

function open_modal_skpd(){
	window.rka_all = {};
	var body = '';
	show_loading();
	list_skpd_sub_bl()
	.then(function(units){
		console.log('data units', units.data);
		window.units_skpd = units.data;				
		
		units.data.forEach(function(b){
			var childUnits = (b.unit || b.units || b.sub_unit || b.sub_skpd || b.children || []).slice();
			var hasChildren = childUnits && Array.isArray(childUnits) && childUnits.length > 0;
			
			// Hitung total child pagu validasi dan giat
			var parentPagu = b.total_rincian != null ? +b.total_rincian : (+b.pagu || 0);
			var totalChildPagu = 0;
			var totalChildGiat = 0;
			if(hasChildren){
				childUnits.forEach(function(u){
					totalChildPagu += (u.total_rincian != null ? +u.total_rincian : (+u.pagu || +u.pagu_indikatif || 0));
					totalChildGiat += (+u.jumlah_sub_kegiatan || 0);
				});
			}

			// Cek apakah di dalam childUnits sudah ada baris kantor induk (kode_skpd sama persis)
			var hasIndukInChild = hasChildren && childUnits.some(function(u){
				return (u.kode_sub_skpd || u.kode_skpd) === b.kode_skpd;
			});

			// Jika b punya anak tapi kantor induk belum ada di daftar anak, sisipkan kantor induk di urutan pertama
			if(hasChildren && !hasIndukInChild){
				var indukGiat = Math.max(0, (+b.jumlah_sub_kegiatan || 0) - totalChildGiat);
				var indukPagu = Math.max(0, parentPagu - totalChildPagu);
				childUnits.unshift({
					id_skpd: b.id_skpd,
					id_unit: b.id_unit || b.id_skpd,
					id_sub_skpd: b.id_unit || b.id_skpd,
					kode_skpd: b.kode_skpd,
					kode_sub_skpd: b.kode_skpd,
					nama_skpd: b.nama_skpd + ' (Kantor Induk)',
					nama_sub_skpd: b.nama_skpd + ' (Kantor Induk)',
					pagu: indukPagu,
					total_rincian: indukPagu,
					jumlah_sub_kegiatan: indukGiat,
					kunci_skpd: b.kunci_skpd || 0,
					kunci_tambah_giat: b.kunci_tambah_giat || 0,
					tahun: b.tahun,
					id_daerah: b.id_daerah,
					is_induk: true
				});
			}

			var parentKey = 'parent-' + b.id_skpd + '-' + (b.id_unit || b.id_skpd);
			rka_all[parentKey] = Object.assign({}, b, { is_parent_summary: hasChildren, child_units_list: childUnits });

			var badgeParent = hasChildren 
				? '<span class="sipd-chip-parent">🏛️ GABUNGAN SE-KABUPATEN</span>'
				: '';

			var statusKunciSkpd = b.kunci_skpd 
				? '<span class="sipd-badge-status sipd-status-locked">🔒 SKPD Terkunci</span>' 
				: '<span class="sipd-badge-status sipd-status-unlocked">🔓 SKPD Terbuka</span>';

			var statusKunciTambah = b.kunci_tambah_giat 
				? '<span class="sipd-badge-status sipd-status-locked">🔒 Tambah Terkunci</span>' 
				: '<span class="sipd-badge-status sipd-status-unlocked">🔓 Tambah Terbuka</span>';

			body += ''
				+ '<tr class="sipd-row-parent">'								
					+ '<td class="text-center" style="width: 40px;"><input type="checkbox" class="parent-skpd sipd-custom-checkbox" data-id-skpd="' + b.id_skpd + '" value="' + parentKey + '"></td>'
					+ '<td>'
						+ '<div class="sipd-skpd-header">'
							+ '<span class="sipd-kode-skpd">' + b.kode_skpd + '</span>'
							+ badgeParent
						+ '</div>'
						+ '<div class="sipd-nama-skpd">' + b.nama_skpd + '</div>'
					+ '</td>'
					+ '<td>'
						+ '<div class="sipd-metric-card">'
							+ '<div class="sipd-metric-item">'
								+ '<span class="sipd-metric-label">' + (hasChildren ? 'Total Kegiatan (Gabungan)' : 'Sub Kegiatan') + '</span>'
								+ '<span class="sipd-metric-val">' + (b.jumlah_sub_kegiatan || 0) + ' giat</span>'
							+ '</div>'
							+ '<div class="sipd-metric-item">'
								+ '<span class="sipd-metric-label">' + (hasChildren ? 'Total Pagu Validasi (Gabungan)' : 'Pagu Validasi') + '</span>'
								+ '<span class="sipd-metric-val sipd-pagu-val">Rp ' + parentPagu.toLocaleString('id-ID') + '</span>'
							+ '</div>'
							+ '<div class="sipd-metric-status">'
								+ statusKunciSkpd
								+ statusKunciTambah
							+ '</div>'
						+ '</div>'
					+ '</td>'								
				+ '</tr>';

			// Tampilkan sub-unit (Kantor Induk, RSUD, Puskesmas, dll) jika ada
			if(hasChildren && childUnits.length > 0){
				childUnits.forEach(function(u){
					var u_id_skpd = u.id_skpd || b.id_skpd;
					var u_id_unit = u.id_sub_skpd || u.id_unit || u.id_skpd;
					var u_key = 'unit-' + u_id_skpd + '-' + u_id_unit;
					var u_kode = u.kode_sub_skpd || u.kode_skpd || b.kode_skpd;
					var u_nama = u.nama_sub_skpd || u.nama_skpd || b.nama_skpd;

					// Tentukan badge kategori
					var badgeChild = '';
					var lowerNama = u_nama.toLowerCase();
					if(u.is_induk || u_kode === b.kode_skpd){
						badgeChild = '<span class="sipd-chip-child sipd-chip-induk">🏢 KANTOR INDUK SAJA</span>';
					} else if(lowerNama.includes('rsud') || lowerNama.includes('rumah sakit')){
						badgeChild = '<span class="sipd-chip-child sipd-chip-rsud">🏥 RSUD</span>';
					} else if(lowerNama.includes('puskesmas') || lowerNama.includes('uptd')){
						badgeChild = '<span class="sipd-chip-child sipd-chip-puskesmas">🩺 PUSKESMAS</span>';
					} else {
						badgeChild = '<span class="sipd-chip-child sipd-chip-sub">SUB UNIT</span>';
					}

					var u_obj = {
						id_skpd: u_id_skpd,
						id_unit: u_id_unit,
						id_sub_skpd: u_id_unit,
						kode_skpd: u_kode,
						nama_skpd: u_nama,
						pagu: +u.pagu || +u.pagu_indikatif || +u.total_rincian || 0,
						batasan_pagu: +u.batasan_pagu || +u.pagu_indikatif || 0,
						pagu_indikatif: +u.pagu_indikatif || 0,
						total_rincian: u.total_rincian != null ? +u.total_rincian : (+u.pagu || +u.pagu_indikatif || 0),
						jumlah_sub_kegiatan: u.jumlah_sub_kegiatan || 0,
						kunci_skpd: u.kunci_skpd || b.kunci_skpd || 0,
						kunci_tambah_giat: u.kunci_tambah_giat || b.kunci_tambah_giat || 0,
						tahun: b.tahun,
						id_daerah: b.id_daerah
					};
					rka_all[u_key] = u_obj;
					body += ''
						+ '<tr class="sipd-row-child">'								
							+ '<td class="text-center" style="width: 40px;"><input type="checkbox" class="child-skpd child-of-' + b.id_skpd + ' sipd-custom-checkbox" value="' + u_key + '"></td>'
							+ '<td>'
								+ '<div class="sipd-child-tree">'
									+ '<div style="flex: 1;">'
										+ '<div class="sipd-skpd-header">'
											+ '<span class="sipd-kode-skpd-child">' + (u_obj.kode_skpd || '') + '</span>'
											+ badgeChild
										+ '</div>'
										+ '<div class="sipd-nama-skpd-child">' + u_obj.nama_skpd + '</div>'
									+ '</div>'
								+ '</div>'
							+ '</td>'
							+ '<td>'
								+ '<div class="sipd-metric-card">'
									+ '<div class="sipd-metric-item">'
										+ '<span class="sipd-metric-label">Sub Kegiatan</span>'
										+ '<span class="sipd-metric-val">' + (u_obj.jumlah_sub_kegiatan || 0) + ' giat</span>'
									+ '</div>'
									+ '<div class="sipd-metric-item">'
										+ '<span class="sipd-metric-label">Pagu Validasi</span>'
										+ '<span class="sipd-metric-val sipd-pagu-val">Rp ' + (+u_obj.total_rincian || 0).toLocaleString('id-ID') + '</span>'
									+ '</div>'
								+ '</div>'
							+ '</td>'								
						+ '</tr>';
				});
			}
		});

		jQuery('#table-extension tbody').html(body);

		// Event: Saat induk dicentang, otomatis centang semua sub-unit di bawahnya
		jQuery('#table-extension').off('change', '.parent-skpd').on('change', '.parent-skpd', function(){
			var idSkpd = jQuery(this).data('id-skpd');
			var isChecked = jQuery(this).is(':checked');
			jQuery('.child-of-' + idSkpd).prop('checked', isChecked);
		});
		run_script('show_modal_sm', {order: [[1, "asc"]]});
		hide_loading();
	})
	.catch(function(err){
		console.error('Error open_modal_skpd:', err);
		hide_loading();
	});
}

function get_renja_lokal(no_popup=false, hapus_sub_keg=false, id_jadwal=''){
	return new Promise(function(resolve, reject){
		window.global_resolve_get_renja_lokal = resolve;
		show_loading();
		pesan_loading('Get data RENJA dari WP-SIPD');
		var _run = 'open_modal_renja';
		if(hapus_sub_keg){
			_run = 'proses_hapus_modal_renja';
		}else if(no_popup){
			_run = 'proses_modal_renja';
		}else{
			id_jadwal = prompt('Masukan ID jadwal! Isikan kata "terbaru" jika ingin menarik data dari jadwal terbuka. Biarkan kosong jika ingin menarik data dari jadwal terkunci yang terakhir.');
		}
		var data = {
		    message:{
		        type: "get-url",
		        content: {
				    url: config.url_server_lokal,
				    type: 'post',
				    data: { 
						action: 'get_renja',
						run: _run,
						id_skpd: idunitskpd,
						tahun_anggaran: _token.tahun,
						api_key: config.api_key,
						id_jadwal: id_jadwal
					},
	    			return: true
				}
		    }
		};
		chrome.runtime.sendMessage(data, function(response) {
		    console.log('responeMessage', response);
		});
	});
}

function open_modal_renja(res, run_proses = false){
	if(res.status == 'error'){
		hide_loading();
		return alert(res.message);
	}
	// load sumber dana di awal agar tidak memberatkan proses yg lain
	get_sumber_dana_master()
	.then(function(data_dana){
		window.global_all_sumber_dana_obj = {};
		if(Array.isArray(data_dana)){
			data_dana.map(function (dana, i) {
				global_all_sumber_dana_obj[dana.kode_dana] = dana;
			});
		}
	}).catch(function(e){
		console.warn('Gagal load master sumber dana:', e);
		window.global_all_sumber_dana_obj = {};
	});

	if(!run_proses){
		pesan_loading(res.message+' run open_modal_renja!');
		window.rka_all = {};
		list_belanja_by_tahun_daerah_unit(idunitskpd)
		.then(function(sub_keg_exist){
			window.rka_sipd = {};
			// sub_keg_exist.data = decrip(sub_keg_exist.data);
			var sub_keg_list = (sub_keg_exist && Array.isArray(sub_keg_exist.data)) ? sub_keg_exist.data : [];
			sub_keg_list.map(function(b, i){
				rka_sipd[b.kode_sub_skpd+' '+b.kode_sub_giat+' '+removeNewlines(b.nama_sub_giat)] = b;
			});

			var result = {
				tidak_ada_di_sipd: [],
				tidak_ada_di_lokal: []
			}

			var rka_lokal = {};
			var body = '';
			var res_data = (res && Array.isArray(res.data)) ? res.data : [];
			res_data.map(function(b, i){
				var keyword = b.kode_sbl;
				rka_all[keyword] = b;

				var nama_sub = b.nama_sub_giat.split(' ');
				var kode_sub = nama_sub.shift();
				kode_sub = kode_sub.replace('X.XX', b.kode_bidang_urusan);
				nama_sub = nama_sub.join(' ');

				rka_lokal[b.kode_sub_skpd+' '+kode_sub+' '+removeNewlines(nama_sub)] = b;
				var existing = "";
				if(rka_sipd[b.kode_sub_skpd+' '+kode_sub+' '+removeNewlines(nama_sub)]){
					existing = " <b>Existing</b>";
				}else{
					result.tidak_ada_di_sipd.push(b);
				}
				body += ''
					+'<tr>'								
						+'<td class="text-center"><input type="checkbox" value="'+keyword+'">'+existing+'</td>'
						+'<td>'+b.kode_sub_skpd+' - '+b.nama_sub_skpd+'</td>'
						+'<td>'+b.nama_program+'</td>'
						+'<td>'+b.nama_giat+'</td>'
						+'<td>'+b.nama_sub_giat+'</td>'
						+'<td>'+formatMoney(b.pagu)+'</td>'								
					+'</tr>';
			});

			// menampilkan sub keg yang ada di sipd dan tidak ada dilokal wp-sipd
			for(var nama_sub in rka_sipd){
				var b = rka_sipd[nama_sub];
				if(!rka_lokal[nama_sub]){
					result.tidak_ada_di_lokal.push(b);
					body += ''
					+'<tr>'								
						+'<td class="text-center tidak-ada-dilokal" nama_sub="'+nama_sub+'"><span style="color: red; font-weight: bold;">Tidak ada di lokal</span></td>'
						+'<td>'+b.kode_sub_skpd+' - '+b.nama_sub_skpd+'</td>'
						+'<td>'+b.kode_program+' '+b.nama_program+'</td>'
						+'<td>'+b.kode_giat+' '+b.nama_giat+'</td>'
						+'<td>'+b.kode_sub_giat+' '+b.nama_sub_giat+'</td>'
						+'<td>'+formatMoney(b.pagu)+'</td>'
					+'</tr>';
				}
			}
			console.log('Cek selisih data sub kegiatan!', result);

			jQuery('#table-extension-renja-lokal tbody').html(body);
			run_script('show_modal', {
				id: 'modal-extension-renja-lokal'
			});
			hide_loading();
			global_resolve_get_renja_lokal();
		});
	}else{
		proses_modal_renja(res.data)
		.then(function(){
			global_resolve_get_renja_lokal();
		});
	}
}

function proses_hapus_modal_renja(res) {
	if(res.status == 'error'){
		hide_loading();
		return alert(res.message);
	}
	list_belanja_by_tahun_daerah_unit(idunitskpd)
	.then(function(sub_keg_exist){
		// sub_keg_exist.data = decrip(sub_keg_exist.data);
		sub_keg_exist.data = sub_keg_exist.data;
		window.rka_sipd = {};
		sub_keg_exist.data.map(function(b, i){
			rka_sipd[b.kode_sub_skpd+' '+b.kode_sub_giat+' '+removeNewlines(b.nama_sub_giat)] = b;
		});
		var rka_lokal = {};
		res.data.map(function(b, i){
			var nama_sub = b.nama_sub_giat.split(' ');
			var kode_sub = nama_sub.shift();
			kode_sub = kode_sub.replace('X.XX', b.kode_bidang_urusan);
			nama_sub = nama_sub.join(' ');
			rka_lokal[b.kode_sub_skpd+' '+kode_sub+' '+removeNewlines(nama_sub)] = b;
		});

		var data_selected = [];
		for(var nama_sub in rka_sipd){
			var b = rka_sipd[nama_sub];
			if(!rka_lokal[nama_sub]){
				data_selected.push(rka_sipd[nama_sub]);
			}
		}
		hapus_modal_renja(data_selected)
		.then(function(){
			global_resolve_get_renja_lokal();
		});
	});
}

function hapus_modal_renja(data_selected_asli = false) {
	return new Promise(function(resolve, reject){
		var data_selected = [];
		if(data_selected_asli){
			data_selected = data_selected_asli;
		}else{
			jQuery('#table-extension-renja-lokal tbody tr .tidak-ada-dilokal').map(function(i, b){
				var nama_sub = jQuery(b).attr('nama_sub');
				data_selected.push(rka_sipd[nama_sub]);
			});
		}
		if(data_selected.length >= 1){
			if(
				data_selected_asli 
				|| confirm('Apakah anda yakin melakukan ini? sub kegiatan yang tidak ada di lokal akan dihapus.')
			){
				show_loading();
				console.log('data_selected', data_selected);
				var last = data_selected.length-1;
				data_selected.reduce(function(sequence, nextData){
					return sequence.then(function(current_data){
						return new Promise(function(resolve_reduce, reject_reduce){
							var options_sub = {
								id_unit: current_data.id_unit,
								id_skpd: current_data.id_skpd,
								id_sub_skpd: current_data.id_sub_skpd,
								id_urusan: current_data.id_urusan,
								id_bidang_urusan: current_data.id_bidang_urusan,
								id_program: current_data.id_program,
								id_giat: current_data.id_giat,
								id_sub_giat: current_data.id_sub_giat,
								pagu: current_data.pagu,
								pagu_n_depan: current_data.pagu_n_depan,
								nama_sub_giat: current_data.nama_sub_giat,
								id_lokasi: _token.daerah_id,
								waktu_awal: current_data.waktu_awal,
								waktu_akhir: current_data.waktu_akhir,
								nama_daerah: _token.daerah_nama,
								nama_unit: current_data.nama_unit,
								nama_skpd: current_data.nama_skpd,
								nama_sub_skpd: current_data.nama_sub_skpd,
								nama_bidang_urusan: '',
								kode_sub_giat: current_data.kode_sub_giat,
								id_daerah_log: _token.daerah_id,
								id_user_log: _token.user_id,
								id_daerah: _token.daerah_id,
								tahun: _token.tahun,
								level_id: _token.level_id,
								created_user: _token.user_id
							};
							options_sub.created_user = current_data.created_user;
							options_sub.set_pagu_user = current_data.set_pagu_user;
							options_sub.pagu_giat = current_data.pagu_giat;
							options_sub.rincian = current_data.rincian;
							options_sub.rinci_giat = current_data.rinci_giat;
							options_sub.kode_bl = current_data.kode_bl;
							options_sub.kode_sbl = current_data.kode_sbl;
							options_sub.id_sub_bl = current_data.id_sub_bl;
							options_sub.created_date = current_data.created_date;
							options_sub.created_time = current_data.created_time;
							options_sub.updated_date = current_data.updated_date;
							options_sub.updated_time = current_data.updated_time;
							options_sub.user_created = current_data.user_created;
							options_sub.user_updated = current_data.user_updated;
							options_sub.nama_urusan = current_data.nama_urusan;
							options_sub.nama_bidang_urusan = current_data.nama_bidang_urusan;
							options_sub.nama_program = current_data.nama_program;
							options_sub.nama_giat = current_data.nama_giat;
							options_sub.nama_sub_giat = current_data.nama_sub_giat;
							options_sub.kode_skpd = current_data.kode_skpd;
							options_sub.kode_sub_skpd = current_data.kode_sub_skpd;
							options_sub.kode_urusan = current_data.kode_urusan;
							options_sub.kode_bidang_urusan = current_data.kode_bidang_urusan;
							options_sub.kode_program = current_data.kode_program;
							options_sub.kode_giat = current_data.kode_giat;
							options_sub.token = token_sub_keg(options_sub);

							// jika mau hapus sub kegiatan
							options_sub.aktivitas = 'delete';
							update_sub_bl(options_sub)
							.then(function(){
								resolve_reduce(nextData);
							});
						})
						.catch(function(e){
							console.log(e);
							return Promise.resolve(nextData);
						});
					})
					.catch(function(e){
						console.log(e);
						return Promise.resolve(nextData);
					});
				}, Promise.resolve(data_selected[last]))
				.then(function(data_last){
					if(!data_selected_asli){
						run_script('hide_modal', {
							id: 'modal-extension-renja-lokal'
						});
						hide_loading();
						alert('Data berhasil dihapus! Refresh halaman ini untuk melihat hasilnya.');
					}
					return resolve();
				})
				.catch(function(e){
					console.log(e);
				});
			}else{
				return resolve();
			}
		}else{
			if(!data_selected_asli){
				alert('Data sub kegiatan yang tidak ada di lokal tidak ditemukan!');
			}else{
				console.log('Data sub kegiatan yang tidak ada di lokal untuk skpd ini tidak ditemukan!');
			}
			return resolve();
		}
	});
}

function find_sub_giat(opsi){
	pesan_loading("Get master sub kegiatan SIPD id unit "+opsi.id_sub_skpd+" "+opsi.nama_sub_skpd);
	return new Promise(function(resolve, reject){
		relayAjax({
			url: config.sipd_url+'api/master/sub_giat/find_sub_giat_by_tahun_daerah_unit',
			type: 'POST',
			data: {
				id_daerah: _token.daerah_id,
				tahun: _token.tahun,
				id_unit: opsi.id_sub_skpd,
				search: opsi.nama_sub_giat
			},
			beforeSend: function (xhr) {			    
				xhr.setRequestHeader("X-API-KEY", x_api_key2());
				xhr.setRequestHeader("X-ACCESS-TOKEN", _token.token);  
			},
			success: function(res){
				return resolve(res.data);
			}
		});
	});
}

function find_bidang_urusan(opsi){
    return new Promise(function(resolve, reject){
		if(typeof get_bidang_urusan_global == 'undefined'){
			window.get_bidang_urusan_global = {};
		}
		var key = opsi.id_sub_skpd+'-'+_token.tahun;
		if(!get_bidang_urusan_global[key]){
			pesan_loading("Get master bidang urusan SIPD id unit "+opsi.id_sub_skpd+" "+opsi.nama_sub_skpd);
			relayAjax({	      	
				url: config.sipd_url+'api/master/bidang_urusan/find_by_id_skpd',
				type: 'POST',
				data: {
					id_skpd: opsi.id_sub_skpd,
					tahun: _token.tahun,
					id_daerah: _token.daerah_id,
					// search[value]: opsi.nama_bidang_urusan
				},
				beforeSend: function (xhr) {			    
					xhr.setRequestHeader("X-API-KEY", x_api_key2());
					xhr.setRequestHeader("X-ACCESS-TOKEN", _token.token);  
				},	
		      	success: function(data){
		      		get_bidang_urusan_global[key] = data;
		      		return resolve(data);
		      	}
		    });
		}else{
      		return resolve(get_bidang_urusan_global[key]);
		}
    });
}

function singkron_skpd_modal(){
	var data_selected = [];
	var seen = {};

	// 1. Kumpulkan seluruh parent-skpd yang dicentang
	jQuery('#table-extension tbody tr input.parent-skpd:checked').each(function(){
		var id = jQuery(this).val();
		var item = rka_all[id];
		if(item){
			var childList = item.child_units_list || item.unit || item.units || item.sub_unit || item.sub_skpd || [];
			if(childList && Array.isArray(childList) && childList.length > 0){
				// Jika induk gabungan dicentang, tarik seluruh unit di bawahnya (Kantor Induk, RSUD, Puskesmas)
				childList.forEach(function(u){
					var u_id_skpd = u.id_skpd || item.id_skpd;
					var u_id_unit = u.id_sub_skpd || u.id_unit || u.id_skpd;
					var u_key = 'unit-' + u_id_skpd + '-' + u_id_unit;
					var u_obj = rka_all[u_key] || {
						id_skpd: u_id_skpd,
						id_unit: u_id_unit,
						id_sub_skpd: u_id_unit,
						kode_skpd: u.kode_sub_skpd || u.kode_skpd || item.kode_skpd,
						nama_skpd: u.nama_sub_skpd || u.nama_skpd || item.nama_skpd,
						pagu: +u.pagu || +u.pagu_indikatif || +u.total_rincian || 0,
						batasan_pagu: +u.batasan_pagu || +u.pagu_indikatif || 0,
						pagu_indikatif: +u.pagu_indikatif || 0,
						total_rincian: u.total_rincian != null ? +u.total_rincian : (+u.pagu || +u.pagu_indikatif || 0),
						jumlah_sub_kegiatan: u.jumlah_sub_kegiatan || 0,
						kunci_skpd: u.kunci_skpd || item.kunci_skpd || 0,
						kunci_tambah_giat: u.kunci_tambah_giat || item.kunci_tambah_giat || 0,
						tahun: item.tahun,
						id_daerah: item.id_daerah
					};
					if(!seen[u_key]){
						seen[u_key] = true;
						data_selected.push(u_obj);
					}
				});
			} else {
				// SKPD mandiri tanpa sub-unit
				if(!seen[id]){
					seen[id] = true;
					data_selected.push(item);
				}
			}
		}
	});

	// 2. Kumpulkan seluruh child-unit yang dicentang secara individual
	jQuery('#table-extension tbody tr input.child-skpd:checked').each(function(){
		var id = jQuery(this).val();
		if(rka_all[id] && !seen[id]){
			seen[id] = true;
			data_selected.push(rka_all[id]);
		}
	});

	if(data_selected.length >= 1){
		console.log('data_selected', data_selected);
		if(confirm('Apakah anda yakin melakukan sinkronisasi untuk ' + data_selected.length + ' unit terpilih? Data lama akan diupdate dengan data terbaru.')){
			singkron_all_unit(data_selected);
		}		
	}else{
		alert('Pilih data SKPD / Unit terlebih dahulu!');
	}
}

function open_modal_subgiat(idunit){	
	var body = '';
	id_unit = idunit ? idunit : _token.unit;
	show_loading();
	list_belanja_by_tahun_daerah_unit(id_unit)
	.then(function(subkeg){
		// subkeg.data = decrip(subkeg.data);
		subkeg.data = subkeg.data;
		console.log('list_belanja_by_tahun_daerah_unit', subkeg.data);
		
		// ubah status sub_keg_bl jadi tidak aktif semua agar jika ada sub keg yang dihapus, sipd lokal bisa ikut terupdate
		new Promise(function(resolve_reduce_nonactive, reject_reduce_nonactive){
			if(typeof promise_nonactive == 'undefined'){
				window.promise_nonactive = {};
			}
			promise_nonactive[id_unit] = resolve_reduce_nonactive;
			var subkeg_aktif = [];
			var raw_subkeg_modal = (subkeg && Array.isArray(subkeg.data)) ? subkeg.data : [];
			raw_subkeg_modal.map(function(b, i){
				// console.log('map',b);
				if(
					b.kode_sub_skpd
				){
					subkeg_aktif.push({kode_sbl: b.kode_sbl});
				}
			});
			var data = {
			    message:{
			        type: "get-url",
			        content: {
					    url: config.url_server_lokal,
					    type: 'post',
					    data: {
					    	action: 'update_nonactive_sub_bl',
							type: 'ri',
							api_key: config.api_key,
							tahun_anggaran: _token.tahun,
							id_unit: id_unit,
							subkeg_aktif: subkeg_aktif
					    },
		    			return: true
					}
			    }
			};
			chrome.runtime.sendMessage(data, function(response) {
			    console.log('responeMessage', response);
			})
		}).then(function(){
			console.log('list bl', subkeg.data);
			window.sub_keg_skpd = (subkeg && Array.isArray(subkeg.data)) ? subkeg.data : [];
			window.sub_keg_skpd.map(function(b, i){
				if(
					b.kode_sub_skpd
				){
					var keyword = b.kode_sbl;
					body += ''
						+'<tr>'								
							+'<td class="text-center"><input type="checkbox" value="'+keyword+'"></td>'
							+'<td>'+b.nama_sub_giat+'</td>'
							+'<td>-</td>'								
						+'</tr>';
				}
			});
			jQuery('#table-extension tbody').html(body);
			run_script('show_modal_sm');
			hide_loading();
		});
	});
}

function singkron_subgiat_modal(sub_keg_asli=false){
	var data_sub_keg_selected = [];
	if(sub_keg_asli){
		data_sub_keg_selected = sub_keg_asli;
	}
	jQuery('#table-extension tbody tr input[type="checkbox"]').map(function(i, b){	
		if(jQuery(b).is(':checked') == true){
			var kode_sbl =  jQuery(b).val();
			(window.sub_keg_skpd || []).map(function(bb, ii){
				if(bb.kode_sbl == kode_sbl){
					data_sub_keg_selected.push(bb);
				}
			});
		}
	});
	if(data_sub_keg_selected.length == 0){
		alert('Pilih sub kegiatan dulu!');
	}else if(
		sub_keg_asli
		|| confirm('Apakah anda yakin melakukan ini? data lama akan diupdate dengan data terbaru.')
	){
		console.log('data_sub_keg_selected', data_sub_keg_selected);
		var id_unit = _token.unit;
		var cat_wp = '';
		var last = data_sub_keg_selected.length-1;
		data_sub_keg_selected.reduce(function(sequence, nextData){
			return sequence.then(function(current_data){
				return new Promise(function(resolve_reduce, reject_reduce){
					if(
						current_data.kode_sub_skpd
					){
						show_loading('singkron SKPD '+current_data.nama_sub_skpd, true);
						cat_wp = current_data.kode_sub_skpd+' '+current_data.nama_sub_skpd;
						var nama_skpd = current_data.nama_skpd.split(' ');
						nama_skpd.shift();
						nama_skpd = nama_skpd.join(' ');
						singkron_rka_ke_lokal({
							id_daerah: current_data.id_daerah,
							tahun: current_data.tahun,
							id_unit: current_data.id_unit,
							id_skpd: current_data.id_skpd,
							id_sub_skpd: current_data.id_sub_skpd,
							id_giat: current_data.id_giat,
							id_program: current_data.id_program,
							id_sub_giat: current_data.id_sub_giat,
							id_urusan: current_data.id_urusan,
							id_bidang_urusan: current_data.id_bidang_urusan,
							action: current_data.action,
							kode_bl: current_data.kode_bl,
							kode_sbl: current_data.kode_sbl,
							idbl: current_data.id_bl,
							idsubbl: current_data.id_sub_bl,
							kode_skpd: current_data.kode_skpd,
							nama_skpd: nama_skpd,
							kode_sub_skpd: current_data.kode_sub_skpd,
							nama_sub_skpd: current_data.nama_sub_skpd,
							pagumurni: current_data.pagumurni,
							pagu: current_data.pagu,
							no_return: true
						}, function(){
							console.log('next reduce', nextData);
							resolve_reduce(nextData);
						});
					}else{
						resolve_reduce(nextData);
					}
				})
				.catch(function(e){
					console.log(e);
					return Promise.resolve(nextData);
				});
			})
			.catch(function(e){
				console.log(e);
				return Promise.resolve(nextData);
			});
		}, Promise.resolve(data_sub_keg_selected[last]))
		.then(function(data_last){
			alert('Berhasil singkron ke DB lokal!');
			run_script('hide_modal');
			hide_loading();
		})
		.catch(function(e){
			console.log(e);
		});
	}
}

function singkron_all_unit(units) {
	show_loading();
	jQuery('#persen-loading').attr('persen', 0);
	jQuery('#persen-loading').html('0%');
	var last = units.length-1;
	jQuery('#persen-loading').attr('total', units.length);
	units.reduce(function(sequence, nextData){
        return sequence.then(function(current_data){
    		return new Promise(function(resolve_reduce, reject_reduce){
				var c_persen = +jQuery('#persen-loading').attr('persen');
				c_persen++;
				jQuery('#persen-loading').attr('persen', c_persen);
				jQuery('#persen-loading').html(((c_persen/units.length)*100).toFixed(2)+'%'+'<br>'+current_data.nama_skpd);
				pesan_loading('singkron SKPD '+current_data.nama_skpd);
				singkron_rka_ke_lokal_all(current_data, function(){
					resolve_reduce(nextData);
				});
			})
            .catch(function(e){
                console.log(e);
                return Promise.resolve(nextData);
            });
        })
        .catch(function(e){
            console.log(e);
            return Promise.resolve(nextData);
        });
    }, Promise.resolve(units[last]))
    .then(function(data_last){
    	alert('Berhasil singkron ke DB lokal!');
    	hide_loading();
    })
    .catch(function(e){
        console.log(e);
    });
}

function singkron_rka_ke_lokal_all(opsi_unit, callback) {
	if((opsi_unit && opsi_unit.id_skpd) || confirm('Apakah anda yakin melakukan ini? data lama akan diupdate dengan data terbaru.')){
		if((!opsi_unit || !opsi_unit.id_skpd)){
			show_loading();
		}
		id_unit = opsi_unit.id_unit || opsi_unit.id_sub_skpd || opsi_unit.id_skpd;
		if(opsi_unit && opsi_unit.id_skpd){
			// script singkron pagu SKPD langsung dari data resmi SIPD (utamakan total_rincian / Pagu Validasi)
			var nilairincian = opsi_unit.total_rincian != null ? +opsi_unit.total_rincian : (+opsi_unit.pagu || 0);
			var nilaipagu = nilairincian;
			var nilaibatasan = +opsi_unit.batasan_pagu || nilaipagu;
			var totalgiat = +opsi_unit.jumlah_sub_kegiatan || 0;

			var opsi = { 
				action: 'set_unit_pagu',
				type: 'ri',
				api_key: config.api_key,
				tahun_anggaran: _token.tahun,
				data : {
					batasanpagu : nilaibatasan,
					id_daerah : _token.daerah_id,
					id_level : _token.id_level || _token.level_id || 2,
					id_skpd : opsi_unit.id_skpd,
					id_unit : opsi_unit.id_unit || opsi_unit.id_skpd,
					id_user : _token.user_id,
					is_anggaran : 1,
					is_deleted : 0,
					is_komponen : 0,
					is_locked : opsi_unit.kunci_skpd || 0,
					is_skpd : 1,
					kode_skpd : opsi_unit.kode_skpd,
					nama_skpd : opsi_unit.nama_skpd,
					kunci_bl : opsi_unit.kunci_skpd || 0,
					kunci_bl_rinci : 0,
					kuncibl : opsi_unit.kunci_skpd || 0,
					kunciblrinci : 0,
					nilaipagu : nilaipagu,
					nilaipagumurni : +opsi_unit.pagu_indikatif || nilaipagu,
					nilairincian : nilairincian,
					pagu_giat : nilaipagu,
					realisasi : 0,
					rinci_giat : 0,
					set_pagu_giat : 0,
					set_pagu_skpd : 0,
					tahun : _token.tahun,
					total_giat : totalgiat,					
					totalgiat : totalgiat
				}
			};
			var data = {
				message:{
					type: "get-url",
					content: {
						url: config.url_server_lokal,
						type: 'post',
						data: opsi,
						return: false
					}
				}
			};
			chrome.runtime.sendMessage(data, function(response) {
				console.log('responeMessage set_unit_pagu', response);
			});
			if(jQuery('#only_pagu').is(':checked')){
				return callback ? callback() : true;
			}
		}
		if(jQuery('#only_pagu').is(':checked')){
			return console.log('Hanya singkron pagu SKPD!');
		}

		if(typeof promise_nonactive == 'undefined'){
			window.promise_nonactive = {};
		}

		// get data belanja
		list_belanja_by_tahun_daerah_unit(id_unit)
		.then(function(subkeg){
			// ubah status sub_keg_bl jadi tidak aktif semua agar jika ada sub keg yang dihapus, sipd lokal bisa ikut terupdate
			new Promise(function(resolve_reduce_nonactive, reject_reduce_nonactive){
				promise_nonactive[id_unit] = resolve_reduce_nonactive;
				var subkeg_aktif = [];
				var raw_subkeg = (subkeg && Array.isArray(subkeg.data)) ? subkeg.data : [];
				raw_subkeg.map(function(b, i){
					// console.log('map',b);
					if(
						b.kode_sub_skpd
					){
						subkeg_aktif.push({kode_sbl: b.kode_sbl});
					}
				});
				var data = {
				    message:{
				        type: "get-url",
				        content: {
						    url: config.url_server_lokal,
						    type: 'post',
						    data: {
						    	action: 'update_nonactive_sub_bl',
								type: 'ri',
								api_key: config.api_key,
								tahun_anggaran: _token.tahun,
								id_unit: id_unit,
								subkeg_aktif: subkeg_aktif
						    },
			    			return: true
						}
				    }
				};
				chrome.runtime.sendMessage(data, function(response) {
				    console.log('responeMessage', response);
				})
			}).then(function(){
				if(opsi_unit && opsi_unit.id_skpd){
					// subkeg.data = decrip(subkeg.data);
					var last = subkeg.data.length-1;
					console.log('subkeg', subkeg.data);
					subkeg.data.reduce(function(sequence, nextData){
						return sequence.then(function(current_data){
							return new Promise(function(resolve_reduce, reject_reduce){
								console.log('current_data subkeg', current_data);
								if(
									current_data.kode_sub_skpd
								){
                                    var nama_skpd = current_data.nama_skpd;
									singkron_rka_ke_lokal({
										id_daerah: current_data.id_daerah,
										tahun: current_data.tahun,
										id_unit: current_data.id_unit,
										id_skpd: current_data.id_skpd,
										id_sub_skpd: current_data.id_sub_skpd,
										id_giat: current_data.id_giat,
										id_program: current_data.id_program,
										id_sub_giat: current_data.id_sub_giat,
										id_urusan: current_data.id_urusan,
										id_bidang_urusan: current_data.id_bidang_urusan,
										kode_bl: current_data.kode_bl,
										kode_sbl: current_data.kode_sbl,
										idbl: current_data.id_bl,
										idsubbl: current_data.id_sub_bl,
										kode_skpd: current_data.kode_skpd || opsi_unit.kode_skpd,
										nama_skpd: current_data.nama_skpd || opsi_unit.nama_skpd,
										kode_sub_skpd: current_data.kode_sub_skpd || opsi_unit.kode_sub_skpd,
										nama_sub_skpd: current_data.nama_sub_skpd || opsi_unit.nama_sub_skpd,
										pagumurni: current_data.pagumurni,
										pagu: current_data.pagu,
										no_return: true
									}, function(){
										console.log('next reduce', nextData);
										resolve_reduce(nextData);
									});
								}else{
									resolve_reduce(nextData);
								}
							})
							.catch(function(e){
								console.log(e);
								return Promise.resolve(nextData);
							});
						})
						.catch(function(e){
							console.log(e);
							return Promise.resolve(nextData);
						});
					}, Promise.resolve(subkeg.data[last]))
					.then(function(data_last){
						if(callback){
							return callback();
						}else{
							alert('Berhasil singkron data ke DB lokal!');
						}
					})
					.catch(function(e){
						console.log(e);
					});
				}else{
					console.log('jika tidak ada muncul data sub giat', subkeg.data);
					open_modal_subgiat(id_unit);
				}
			});	
		});
	}
}

function get_sub_keg_form(id_sub_bl){
	return new Promise(function(resolve, reject){
		getFreshSipdToken().then(function(token){
			var apiUrl = 'https://sipd.kemendagri.go.id/penganggaran/v1/belanja/sub-kegiatan/' + id_sub_bl + '/form';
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
					console.warn('get_sub_keg_form response not ok:', res.status);
					return resolve({});
				}
				return res.json();
			})
			.then(function(data){
				resolve(data || {});
			})
			.catch(function(err){
				console.error('Error get_sub_keg_form:', err);
				resolve({});
			});
		}).catch(function(err){
			console.error('Token error in get_sub_keg_form:', err);
			resolve({});
		});
	});
}

function get_sub_keg_kegiatan(id_sub_bl){
	return new Promise(function(resolve, reject){
		getFreshSipdToken().then(function(token){
			var apiUrl = 'https://sipd.kemendagri.go.id/penganggaran/v1/belanja/sub-kegiatan/' + id_sub_bl + '/kegiatan';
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
					console.warn('get_sub_keg_kegiatan response not ok:', res.status);
					return resolve({});
				}
				return res.json();
			})
			.then(function(data){
				resolve(data || {});
			})
			.catch(function(err){
				console.error('Error get_sub_keg_kegiatan:', err);
				resolve({});
			});
		}).catch(function(err){
			console.error('Token error in get_sub_keg_kegiatan:', err);
			resolve({});
		});
	});
}

function get_rinci_sub_bl_v1(id_sub_bl){
	return new Promise(function(resolve, reject){
		getFreshSipdToken().then(function(token){
			var allItems = [];
			function fetchPage(page){
				var apiUrl = 'https://sipd.kemendagri.go.id/penganggaran/v1/belanja/sub-kegiatan/' + id_sub_bl + '/rincian?page=' + page + '&limit=100';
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
						console.warn('get_rinci_sub_bl_v1 page ' + page + ' not ok:', res.status);
						return resolve(allItems);
					}
					return res.json();
				})
				.then(function(data){
					var items = data.items || data.data || [];
					allItems = allItems.concat(items);
					if(items.length >= 100){
						fetchPage(page + 1);
					}else{
						resolve(allItems);
					}
				})
				.catch(function(err){
					console.error('Error get_rinci_sub_bl_v1 page ' + page + ':', err);
					resolve(allItems);
				});
			}
			fetchPage(1);
		}).catch(function(err){
			console.error('Token error in get_rinci_sub_bl_v1:', err);
			resolve([]);
		});
	});
}

function singkron_rka_ke_lokal(opsi, callback) {
	if(
		(opsi && (opsi.id_sub_bl || opsi.idsubbl || opsi.kode_bl))
		|| confirm('Apakah anda yakin melakukan ini? data lama akan diupdate dengan data terbaru.')
	){
		if(!opsi || (!opsi.id_sub_bl && !opsi.idsubbl)){
			show_loading();
		}
		var id_unit = opsi.id_skpd ? opsi.id_skpd : _token.unit;
		if(opsi && opsi.id_unit){
			id_unit = opsi.id_unit;
		}
		var idsubbl = opsi.id_sub_bl || opsi.idsubbl;
		if(!idsubbl){
			alert('ID Sub Kegiatan tidak ditemukan!');
			hide_loading();
			return;
		}

		var kode_skpd = opsi.kode_skpd || '';
		var nama_skpd = opsi.nama_skpd || '';
		var kode_sub_skpd = opsi.kode_sub_skpd || kode_skpd;
		var nama_sub_skpd = opsi.nama_sub_skpd || nama_skpd;
		var kode_bl = opsi.kode_bl || '';
		var kode_sbl = opsi.kode_sbl || '';
		var idbl = opsi.id_bl || opsi.idbl || 0;
		var pagu = opsi.pagu || 0;

		pesan_loading('Mengambil data form, kegiatan & rincian sub-kegiatan: ' + (opsi.nama_sub_giat || kode_sbl || idsubbl));

		Promise.all([
			get_sub_keg_form(idsubbl),
			get_sub_keg_kegiatan(idsubbl),
			get_rinci_sub_bl_v1(idsubbl)
		]).then(function(results){
			var form = results[0] || {};
			var giat = results[1] || {};
			var rincianItems = results[2] || [];

			console.log('Sub-kegiatan detail fetched:', { idsubbl: idsubbl, form: form, giat: giat, rincianCount: rincianItems.length });

			if(form.kode_sub_skpd){
				kode_sub_skpd = form.kode_sub_skpd;
			}
			if(form.nama_sub_skpd){
				nama_sub_skpd = form.nama_sub_skpd;
			}
			if(form.pagu){
				pagu = form.pagu;
			}
			if(!kode_sbl && form.kode_sub_giat){
				kode_sbl = (kode_sub_skpd || kode_skpd) + '.' + (giat.kode_program || '') + '.' + (giat.kode_giat || '') + '.' + form.kode_sub_giat;
			}
			if(!kode_bl && giat.kode_program && giat.kode_giat){
				kode_bl = (kode_sub_skpd || kode_skpd) + '.' + giat.kode_program + '.' + giat.kode_giat;
			}

			var data_rka = {
				action: 'singkron_rka',
				type: 'ri',
				tahun_anggaran: _token.tahun || form.tahun || "2027",
				api_key: config.api_key,
				rka: {},
				rka_all: [],
				kode_skpd: kode_skpd,
				nama_skpd: nama_skpd,
				kode_sub_skpd: kode_sub_skpd,
				pagu: pagu,
				idbl: idbl,
				idsubbl: idsubbl,
				kode_bl: kode_bl,
				kode_sbl: kode_sbl,
				data_unit: {},
				dataBl: {},
				dataCapaian: {},
				dataDana: {},
				dataLb7: {},
				dataTag: {},
				dataEs3: {},
				dataHasil: {},
				dataOutput: {},
				dataLokout: {},
				dataOutputGiat: {}
			};

			data_rka.data_unit[0] = {
				id_skpd: form.id_sub_skpd || id_unit,
				kode_skpd: kode_skpd,
				nama_skpd: nama_skpd
			};

			// 1. Data Sub Kegiatan Belanja (Target tabel: data_sub_keg_bl)
			data_rka.dataBl[0] = {
				id_sub_bl: idsubbl,
				id_unik_sub_bl: form.version || idsubbl,
				id_unit: id_unit,
				id_skpd: opsi.id_skpd || form.id_skpd || id_unit,
				id_sub_skpd: form.id_sub_skpd || opsi.id_sub_skpd || id_unit,
				id_pptk: 0,
				id_urusan_pusat: 0,
				id_bidang_urusan_pusat: 0,
				id_urusan: 0,
				id_bidang_urusan: (form.bidang_urusan && form.bidang_urusan.id) ? form.bidang_urusan.id : (opsi.id_bidang_urusan || 0),
				id_program: opsi.id_program || 0,
				id_giat: opsi.id_giat || 0,
				id_bl: idbl,
				id_sub_giat: form.id_sub_giat || opsi.id_sub_giat || 0,
				no_program: '',
				no_giat: '',
				no_sub_giat: '',
				pagu: +form.pagu || +pagu || 0,
				id_dana: (form.sumber_dana && form.sumber_dana[0]) ? form.sumber_dana[0].id_dana : 0,
				id_lokasi: form.id_lokasi || 86,
				waktu_awal: form.waktu_awal || 1,
				waktu_akhir: form.waktu_akhir || 12,
				pagu_indikatif: +form.pagu || +pagu || 0,
				output_sub_giat: (form.indikator && form.indikator.tolak_ukur) ? form.indikator.tolak_ukur : '',
				pagu_n2_lalu: 0,
				pagu_n_lalu: 0,
				pagu_n_depan: +form.pagu_n_depan || 0,
				pagu_n2_depan: +form.pagu_n2_depan || 0,
				kunci_bl: 0,
				kunci_bl_rinci: 0,
				kunci_bl_akb: 0,
				rkpd_murni: +form.pagu || +pagu || 0,
				rkpd_pak: 0,
				pagumurni: +form.pagu || +pagu || 0,
				nama_unit: nama_sub_skpd,
				nama_skpd: nama_skpd,
				nama_sub_skpd: nama_sub_skpd,
				nama_urusan: '',
				nama_bidang_urusan: (form.bidang_urusan && form.bidang_urusan.nama) ? form.bidang_urusan.nama : '',
				nama_program: giat.nama_program || opsi.nama_program || '',
				nama_giat: giat.nama_giat || opsi.nama_giat || '',
				nama_bl: giat.nama_giat || opsi.nama_giat || '',
				nama_sub_giat: (form.kode_sub_giat || '') + ' ' + (form.nama_sub_giat || opsi.nama_sub_giat || ''),
				nama_pptk: '',
				nama_urusan_pusat: '',
				nama_bidang_urusan_pusat: '',
				nama_dana: (form.sumber_dana && form.sumber_dana[0]) ? form.sumber_dana[0].nama : '',
				nama_lokasi: form.nama_lokasi || '',
				kua_murni: 0,
				kua_pak: 0,
				kode_skpd: kode_skpd,
				kode_sub_skpd: kode_sub_skpd,
				kode_urusan: '',
				kode_urusan_pusat: '',
				kode_bidang_urusan: '',
				kode_bidang_urusan_pusat: '',
				kode_program: giat.kode_program || opsi.kode_program || '',
				kode_giat: giat.kode_giat || opsi.kode_giat || '',
				kode_sub_giat: form.kode_sub_giat || opsi.kode_sub_giat || '',
				kode_dana: '',
				sasaran: giat.sasaran || '',
				indikator: (form.indikator && form.indikator.tolak_ukur) ? form.indikator.tolak_ukur : '',
				satuan: (form.indikator && form.indikator.satuan) ? form.indikator.satuan : '',
				id_rpjmd: 0,
				target_1: (form.indikator && form.indikator.target) ? form.indikator.target : '',
				target_2: '',
				target_3: '',
				target_4: '',
				target_5: '',
				id_label_bl: '',
				id_label_kokab: (form.prioritas && form.prioritas.id_kab_kota) ? form.prioritas.id_kab_kota : '',
				id_label_prov: (form.prioritas && form.prioritas.id_provinsi) ? form.prioritas.id_provinsi : '',
				id_label_pusat: (form.prioritas && form.prioritas.id_pusat) ? form.prioritas.id_pusat : '',
				label_kokab: (form.prioritas && form.prioritas.kab_kota) ? form.prioritas.kab_kota : '',
				label_prov: (form.prioritas && form.prioritas.provinsi) ? form.prioritas.provinsi : '',
				label_pusat: (form.prioritas && form.prioritas.pusat) ? form.prioritas.pusat : ''
			};

			// Sumber Dana
			(form.sumber_dana || []).forEach(function(d){
				data_rka.dataDana[d.id_dana] = {
					namadana: d.nama,
					kodedana: '',
					iddana: d.id_dana,
					iddanasubbl: 0,
					pagudana: +d.pagu_dana || 0,
					id_sub_bl: idsubbl,
					is_locked: 0
				};
			});

			// Lokasi
			(form.lokasi || []).forEach(function(d, i){
				data_rka.dataLokout[i] = {
					idcamat: d.id_camat || 0,
					iddetillokasi: 0,
					idkabkota: d.id_kab_kota || 86,
					idlurah: d.id_lurah || 0,
					id_sub_bl: idsubbl,
					tahun: _token.tahun || "2027",
					daerahteks: d.nama_kab_kota || 'Kab. Kediri',
					camatteks: d.nama_camat || '',
					lurahteks: d.nama_lurah || ''
				};
			});

			// 2. Data Capaian Program / Kegiatan (Target tabel: data_capaian_prog_sub_keg)
			(giat.capaian || []).forEach(function(d, i){
				data_rka.dataCapaian[i] = {
					satuancapaian: d.satuan,
					targetcapaianteks: d.target,
					capaianteks: d.tolak_ukur,
					targetcapaian: d.target,
					id_capaian_bl: d.id,
					id_bl: idbl,
					id_unit: id_unit,
					id_skpd: form.id_sub_skpd || id_unit,
					id_sub_skpd: form.id_sub_skpd || id_unit,
					id_program: opsi.id_program || 0,
					id_giat: opsi.id_giat || 0,
					kode_rpjm: ''
				};
			});

			// 3. Data Indikator Keluaran Sub Kegiatan & Kegiatan (Target tabel: data_sub_keg_indikator)
			if(form.indikator && form.indikator.tolak_ukur){
				data_rka.dataOutput[0] = {
					outputteks: form.indikator.tolak_ukur,
					targetoutput: form.indikator.target,
					satuanoutput: form.indikator.satuan,
					targetoutputteks: form.indikator.target,
					idoutputbl: idsubbl,
					tolok_ukur_sub: form.indikator.tolak_ukur,
					target_sub: form.indikator.target,
					target_sub_teks: form.indikator.target,
					satuan_sub: form.indikator.satuan,
					id_sub_bl: idsubbl,
					id_unit: id_unit,
					id_skpd: form.id_sub_skpd || id_unit,
					id_sub_skpd: form.id_sub_skpd || id_unit,
					id_program: opsi.id_program || 0,
					id_giat: opsi.id_giat || 0,
					id_sub_giat: form.id_sub_giat || opsi.id_sub_giat || 0
				};
			}
			(giat.keluaran || []).forEach(function(d, i){
				data_rka.dataOutputGiat[i] = {
					id_giat: opsi.id_giat || 0,
					id_program: opsi.id_program || 0,
					id_skpd: form.id_sub_skpd || id_unit,
					id_sub_skpd: form.id_sub_skpd || id_unit,
					id_unit: id_unit,
					kode_renstra: '',
					kode_rpjm: '',
					id_output_giat: d.id,
					outputteks: d.tolak_ukur,
					satuanoutput: d.satuan,
					targetoutput: d.target,
					targetoutputteks: d.target
				};
			});

			// 4. Data RKA Rincian Belanja (Target tabel: data_rka)
			var _leng = config.jml_rincian || 200;
			var _data_all = [];
			var _data = [];
			var all_rka_items = [];

			rincianItems.forEach(function(item, i){
				var vol1 = (item.volume && item.volume[0]) ? item.volume[0].vol : '';
				var sat1 = (item.volume && item.volume[0]) ? item.volume[0].satuan : '';
				var vol2 = (item.volume && item.volume[1]) ? item.volume[1].vol : '';
				var sat2 = (item.volume && item.volume[1]) ? item.volume[1].satuan : '';
				var vol3 = (item.volume && item.volume[2]) ? item.volume[2].vol : '';
				var sat3 = (item.volume && item.volume[2]) ? item.volume[2].satuan : '';
				var vol4 = (item.volume && item.volume[3]) ? item.volume[3].vol : '';
				var sat4 = (item.volume && item.volume[3]) ? item.volume[3].satuan : '';

				var nama_dana = (data_rka.dataDana[item.id_dana] ? data_rka.dataDana[item.id_dana].namadana : '');
				var penerimaNama = item.penerima || item.penerima_bantuan || '';
				var namaKomponenRinci = item.nama_standar_harga || (penerimaNama ? (item.jenis_bl ? penerimaNama + ' [' + item.jenis_bl + ']' : penerimaNama) : item.nama_akun);

				var _rka = {
					action: 'singkron_rka',
					id_rinci_sub_bl: item.id_rinci_sub_bl,
					id_unik: item.version || item.id_rinci_sub_bl,
					tahun: _token.tahun || "2027",
					id_daerah: _token.daerah_id || 86,
					id_unit: id_unit,
					id_bl: idbl,
					id_sub_bl: idsubbl,
					id_subs_sub_bl: item.id_subs_sub_bl,
					id_ket_sub_bl: item.id_ket_sub_bl,
					id_akun: item.id_akun,
					id_standar_harga: item.id_standar_harga,
					id_standar_nfs: 0,
					pajak: +item.pajak || 0,
					pajak_murni: +item.pajak || 0,
					totalpajak: +item.pajak || 0,
					volume: vol1,
					volume_murni: vol1,
					harga_satuan: +item.harga_satuan || 0,
					harga_satuan_murni: +item.harga_satuan || 0,
					koefisien: item.koefisien,
					koefisien_murni: item.koefisien,
					total_harga: +item.total_harga || 0,
					rincian: +item.total_harga || 0,
					rincian_murni: +item.total_harga || 0,
					volum1: vol1,
					sat1: sat1,
					volum2: vol2,
					sat2: sat2,
					volum3: vol3,
					sat3: sat3,
					volum4: vol4,
					sat4: sat4,
					satuan: sat1,
					created_user: item.user_created,
					created_at: item.created_date + ' ' + item.created_time,
					createddate: item.created_date,
					createdtime: item.created_time,
					updated_user: item.user_updated,
					updated_at: item.updated_date + ' ' + item.updated_time,
					updateddate: item.updated_date,
					updatedtime: item.updated_time,
					user1: item.user_created,
					user2: item.user_updated,
					id_jadwal_murni: 0,
					is_lokus_akun: penerimaNama ? 1 : 0,
					lokus_akun_teks: penerimaNama,
					penerima: penerimaNama,
					jenis_bl: item.jenis_bl,
					id_blt: 0,
					id_usulan: 0,
					id_jenis_usul: 0,
					id_skpd: form.id_sub_skpd || id_unit,
					id_sub_skpd: form.id_sub_skpd || id_unit,
					id_program: opsi.id_program || 0,
					id_giat: opsi.id_giat || 0,
					id_sub_giat: form.id_sub_giat || opsi.id_sub_giat || 0,
					rkpd_murni: +item.total_harga || 0,
					rkpd_pak: 0,
					set_sisa_kontrak: 0,
					nama_daerah: 'Kab. Kediri',
					nama_unit: nama_sub_skpd,
					nama_bl: giat.nama_giat || opsi.nama_giat || '',
					nama_sub_bl: (form.kode_sub_giat || '') + ' ' + (form.nama_sub_giat || opsi.nama_sub_giat || ''),
					nama_subs_sub_bl: item.kelompok || '',
					nama_ket_sub_bl: item.keterangan || '',
					nama_akun: item.kode_akun + ' ' + item.nama_akun,
					nama_standar_harga: item.nama_standar_harga || item.nama_akun,
					nama_komponen: namaKomponenRinci,
					nama_standar_nfs: '',
					nama_jadwal_murni: '',
					nama_blt: '',
					nama_usulan: '',
					nama_jenis_usul: '',
					nama_skpd: nama_skpd,
					nama_sub_skpd: nama_sub_skpd,
					nama_program: giat.nama_program || opsi.nama_program || '',
					nama_giat: giat.nama_giat || opsi.nama_giat || '',
					nama_sub_giat: form.nama_sub_giat || opsi.nama_sub_giat || '',
					kode_daerah: '35.06',
					kode_unit: kode_sub_skpd,
					kode_akun: item.kode_akun,
					kode_standar_harga: item.kode_standar_harga,
					kode_skpd: kode_skpd,
					kode_sub_skpd: kode_sub_skpd,
					kode_program: giat.kode_program || opsi.kode_program || '',
					kode_giat: giat.kode_giat || opsi.kode_giat || '',
					kode_sub_giat: form.kode_sub_giat || opsi.kode_sub_giat || '',
					kua_murni: 0,
					kua_pak: 0,
					id_dana: item.id_dana,
					id_jadwal: 0,
					is_locked: 0,
					akun_locked: 0,
					ssh_locked: 0,
					spek_komponen: item.spek,
					id_subs_sub_bl: item.id_subs_sub_bl,
					id_ket_sub_bl: item.id_ket_sub_bl,
					idketerangan: item.id_ket_sub_bl,
					idsubtitle: item.id_subs_sub_bl,
					ket_bl_teks: item.keterangan || '',
					subs_bl_teks: {
						subs_asli: item.kelompok || '',
						substeks: item.kelompok || '',
						sumber_dana: {
							id_dana: item.id_dana,
							nama_dana: nama_dana,
							is_paket: item.is_paket ? 1 : 0,
							kode_dana: '',
							id_subtitle: item.id_subs_sub_bl,
							subtitle_teks: item.kelompok || '',
							is_locked: 0
						}
					},
					id_jenis_barjas: 0,
					id_metode_barjas: 0,
					id_prop_penerima: 0,
					id_camat_penerima: 0,
					id_kokab_penerima: 0,
					id_lurah_penerima: 0,
					id_penerima: 0,
					idkomponen: 0
				};

				all_rka_items.push(_rka);
				_data.push(_rka);
				if((i + 1) % _leng === 0){
					_data_all.push(_data);
					_data = [];
				}
			});
			if(_data.length > 0){
				_data_all.push(_data);
			}

			if(opsi && opsi.action && opsi.action === 'singkron_rka_tanpa_rincian'){
				_data_all = [];
			}

			if(typeof continue_singkron_rka == 'undefined'){
				window.continue_singkron_rka = {};
			}

			if(_data_all.length === 0){
				data_rka.no_page = 1;
				data_rka.total_page = 1;
				data_rka.rka = {};
				data_rka.rka_all = [];

				new Promise(function(resolve_empty){
					if(!opsi.tidak_kirim_ke_lokal){
						var reqData = {
							message: {
								type: "get-url",
								content: {
									url: config.url_server_lokal,
									type: 'post',
									data: data_rka,
									return: true
								}
							}
						};

						continue_singkron_rka[kode_sbl] = {
							no_resolve: false,
							resolve: resolve_empty,
							next: null,
							alert: false
						};

						chrome.runtime.sendMessage(reqData, function(response){
							console.log('Singkron RKA tanpa rincian response:', response);
						});
					}else{
						resolve_empty();
					}
				}).then(function(){
					pesan_loading('Selesai kirim data ke DB lokal (tanpa rincian): ' + kode_sbl);
					if(callback){
						callback(data_rka);
					}
				});
			}else{
				var no_page = 0;
				var total_page = _data_all.length;

				_data_all.reduce(function(sequence, current_batch){
					return sequence.then(function(){
						return new Promise(function(resolve_batch, reject_batch){
							no_page++;
							data_rka.no_page = no_page;
							data_rka.total_page = total_page;
							data_rka.rka = {};
							current_batch.forEach(function(r, idx){
								data_rka.rka[idx] = r;
							});

							if(!opsi.tidak_kirim_ke_lokal){
								var reqData = {
									message: {
										type: "get-url",
										content: {
											url: config.url_server_lokal,
											type: 'post',
											data: data_rka,
											return: true
										}
									}
								};

								continue_singkron_rka[kode_sbl] = {
									no_resolve: false,
									resolve: resolve_batch,
									next: null,
									alert: false
								};

								chrome.runtime.sendMessage(reqData, function(response){
									console.log('Singkron RKA batch ' + no_page + '/' + total_page + ' response:', response);
								});
							}else{
								resolve_batch();
							}
						});
					});
				}, Promise.resolve())
				.then(function(){
					pesan_loading('Selesai kirim rincian ke DB lokal: ' + kode_sbl);
					if(callback){
						data_rka.rka = false;
						data_rka.rka_all = all_rka_items;
						callback(data_rka);
					}
				});
			}
		}).catch(function(err){
			console.error('Error in singkron_rka_ke_lokal:', err);
			if(callback){
				callback();
			}
		});
	}
}

function getJadwalAktifRenja(){
	return new Promise(function(resolve, reduce){
		relayAjax({
			url: config.sipd_url+'api/jadwal/renja_jadwal/cek_aktif',
			cache: true,
			type: 'post',
			data: {
				id_daerah: _token.daerah_id,
				tahun: _token.tahun,
			},
			beforeSend: function (xhr) {
			    xhr.setRequestHeader("x-api-key", x_api_key2());
				xhr.setRequestHeader("x-access-token", _token.token);
			},
			success: function(ret){
				relayAjax({
					url: config.sipd_url+'api/master/tahapan/view/'+ret.data[0].id_tahap,
					cache: true,
					beforeSend: function (xhr) {
					    xhr.setRequestHeader("x-api-key", x_api_key2());
						xhr.setRequestHeader("x-access-token", _token.token);
					},
					success: function(ret2){
						ret.data[0].detail_tahap = ret2.data[0];
						resolve(ret.data[0]);
					}
				});
			}
		});
	});
}

function get_skpd(tahun, iddaerah, idskpd){
    return new Promise(function(resolve, reject){
		relayAjax({	      	
			url: config.sipd_url+'api/master/skpd/view/'+idskpd+'/'+tahun+'/'+iddaerah,			
			type: 'GET',	      				
			processData: false,
			contentType : 'application/json',
			beforeSend: function (xhr) {			    
				xhr.setRequestHeader("X-API-KEY", x_api_key2());
				xhr.setRequestHeader("X-ACCESS-TOKEN", _token.token);  
			},	
	      	success: function(skpd){
	      		return resolve(skpd);
	      	}
	    });
    });
}

function list_belanja_by_tahun_daerah_unit(idskpd, page=1){    
    return new Promise(function(resolve, reject){    	
		getFreshSipdToken().then(function(token){
			var allRawItems = [];
			function fetchSubKeg(curPage){
				var apiUrl = 'https://sipd.kemendagri.go.id/penganggaran/v1/belanja/perangkat-daerah/' + idskpd + '/sub-kegiatan?page=' + curPage + '&limit=100';
				console.log('Sending list_belanja_by_tahun_daerah_unit page ' + curPage + ' to:', apiUrl);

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
					console.log('list_belanja_by_tahun_daerah_unit response page ' + curPage + ':', resp);
					var rawItems = resp.items || resp.data || [];
					allRawItems = allRawItems.concat(rawItems);
					if(rawItems.length >= 100){
						fetchSubKeg(curPage + 1);
					}else{
						processSubKegItems(allRawItems, resp);
					}
				})
				.catch(function(err){
					console.error('Error fetching list_belanja_by_tahun_daerah_unit:', err);
					if(allRawItems.length > 0){
						processSubKegItems(allRawItems, {});
					}else{
						resolve({ data: [] });
					}
				});
			}

			function processSubKegItems(rawItems, resp){
				var mapped = [];
				rawItems.forEach(function(b){
					var obj = Object.assign({}, b, {
						id_daerah: _token.daerah_id || 86,
						tahun: _token.tahun || "2027",
						id_unit: idskpd,
						id_skpd: b.id_skpd || idskpd,
						id_sub_skpd: b.id_sub_skpd || idskpd,
						pagu: +b.pagu || 0,
						pagumurni: +b.pagu_indikatif || +b.pagu || 0,
						rincian: +b.total_rincian || +b.pagu || 0,
						rinci_giat: +b.total_rincian || 0,
						kode_bl: b.kode_skpd + '.' + b.kode_program + '.' + b.kode_giat,
						kode_sbl: (b.kode_sub_skpd || b.kode_skpd) + '.' + b.kode_program + '.' + b.kode_giat + '.' + b.kode_sub_giat,
						id_bl: b.id_giat,
						idbl: b.id_giat,
						idsubbl: b.id_sub_bl
					});
					mapped.push(obj);
				});

				var all_sub_keg = {};
				mapped.forEach(function(b){
					var key = b.kode_sub_skpd + ' ' + b.kode_sub_giat + ' ' + removeNewlines(b.nama_sub_giat);
					if(!all_sub_keg[key] || all_sub_keg[key].rincian == 0){
						all_sub_keg[key] = b;
					}
				});
				var new_res = [];
				for(var i in all_sub_keg){
					new_res.push(all_sub_keg[i]);
				}

				return resolve({ data: new_res, meta: resp.meta || {} });
			}

			fetchSubKeg(page || 1);
		}).catch(function(err){
			console.error('Token error in list_belanja_by_tahun_daerah_unit:', err);
			return resolve({ data: [] });
		});
    });
}

function find_by_tahun_daerah_unit(idskpd){    
    return new Promise(function(resolve, reject){    	
		relayAjax({
			url: config.sipd_url+'api/master/skpd/find_by_tahun_daerah_unit?tahun='+_token.tahun+'&id_daerah='+_token.daerah_id+'&id_unit='+idskpd+'&search=',
			type: 'GET',
			beforeSend: function (xhr) {
				xhr.setRequestHeader("X-API-KEY", x_api_key2());
				xhr.setRequestHeader("X-ACCESS-TOKEN", _token.token);  
			},
	      	success: function(ret){
	      		return resolve(ret);
	      	}
	    });
    });
}

function setup_unit(idunit){    
    return new Promise(function(resolve, reject){    	
		relayAjax({
			url: config.sipd_url+'api/renja/setup_unit/find_by_id_unit',                                    
			type: 'POST',	      				
			data: {            
				id_daerah: _token.daerah_id,				
				tahun: _token.tahun,
				id_unit: idunit
			},
			beforeSend: function (xhr) {			    
				xhr.setRequestHeader("X-API-KEY", x_api_key2());
				xhr.setRequestHeader("X-ACCESS-TOKEN", _token.token);  
			},
	      	success: function(opd){
	      		return resolve(opd);
	      	}
	    });
    });
}

function get_pagu_validasi(tahun, iddaerah, idskpd){
    return new Promise(function(resolve, reject){
		relayAjax({	      	
			url: config.sipd_url+'api/renja/setup_unit/pagu_validasi?tahun='+tahun+'&id_daerah='+iddaerah+'&id_unit='+idskpd,			
			type: 'GET',	      							
			contentType : 'application/json',
			beforeSend: function (xhr) {			    
				xhr.setRequestHeader("X-API-KEY", x_api_key2());
				xhr.setRequestHeader("X-ACCESS-TOKEN", _token.token);  
			},	
	      	success: function(data){
	      		return resolve(data);
	      	}
	    });
    });
}

function total_usul_bantuan(idskpd){    
    return new Promise(function(resolve, reject){    	
		relayAjax({
			url: config.sipd_url+'api/usulan/usul_bantuan/total_approve',                                    
			type: 'POST',	      				
			data: {            
				id_daerah: _token.daerah_id,				
				tahun: _token.tahun,
				id_skpd: idskpd,
				is_anggaran: global_is_anggaran
			},
			beforeSend: function (xhr) {			    
				xhr.setRequestHeader("X-API-KEY", x_api_key2());
				xhr.setRequestHeader("X-ACCESS-TOKEN", _token.token);  
			},
	      	success: function(asmas){
	      		return resolve(asmas);
	      	}
	    });
    });
}

function total_usul_pokir(idskpd){    
    return new Promise(function(resolve, reject){    	
		relayAjax({
			url: config.sipd_url+'api/usulan/usul_pokir/total_approve',                                    
			type: 'POST',	      				
			data: {            
				id_daerah: _token.daerah_id,				
				tahun: _token.tahun,
				id_skpd: idskpd,
				is_anggaran: global_is_anggaran
			},
			beforeSend: function (xhr) {			    
				xhr.setRequestHeader("X-API-KEY", x_api_key2());
				xhr.setRequestHeader("X-ACCESS-TOKEN", _token.token);  
			},
	      	success: function(pokir){
	      		return resolve(pokir);
	      	}
	    });
    });
}

function sub_bl_view(id_sub_bl){    
    return new Promise(function(resolve, reject){    	
		relayAjax({
			url: config.sipd_url+'api/renja/sub_bl/view/'+id_sub_bl,                                    
			type: 'POST',	      				
			data: {            
				id_daerah: _token.daerah_id,				
				tahun: _token.tahun,
				is_anggaran: global_is_anggaran
			},
			beforeSend: function (xhr) {			    
				xhr.setRequestHeader("X-API-KEY", x_api_key2());
				xhr.setRequestHeader("X-ACCESS-TOKEN", _token.token);  
			},
	      	success: function(sub_bl_view){
	      		return resolve(sub_bl_view);
	      	}
	    });
    });
}

function master_label_giat(){    
    return new Promise(function(resolve, reject){    	
		relayAjax({
			url: config.sipd_url+'api/master/label_giat/list',                                    
			type: 'POST',	      				
			data: {            
				id_daerah: _token.daerah_id,				
				tahun: _token.tahun
			},
			beforeSend: function (xhr) {			    
				xhr.setRequestHeader("X-API-KEY", x_api_key2());
				xhr.setRequestHeader("X-ACCESS-TOKEN", _token.token);  
			},
	      	success: function(master_label_giat){
	      		return resolve(master_label_giat);
	      	}
	    });
    });
}

function master_lokasi(){    
    return new Promise(function(resolve, reject){    	
		relayAjax({
			url: config.sipd_url+'api/master/daerah/lokasi',                                    
			type: 'POST',	      				
			data: {            
				id_daerah: _token.daerah_id,				
				tahun: _token.tahun
			},
			beforeSend: function (xhr) {			    
				xhr.setRequestHeader("X-API-KEY", x_api_key2());
				xhr.setRequestHeader("X-ACCESS-TOKEN", _token.token);  
			},
	      	success: function(master_lokasi){
	      		return resolve(master_lokasi);
	      	}
	    });
    });
}

function master_sumberdana(){    
    return new Promise(function(resolve, reject){    	
		relayAjax({
			url: config.sipd_url+'api/master/sumber_dana/list',                                    
			type: 'POST',	      				
			data: {            
				id_daerah: _token.daerah_id,				
				tahun: _token.tahun,
				length: 1000,
			},
			beforeSend: function (xhr) {			    
				xhr.setRequestHeader("X-API-KEY", x_api_key2());
				xhr.setRequestHeader("X-ACCESS-TOKEN", _token.token);  
			},
	      	success: function(master_sumberdana){
	      		return resolve(master_sumberdana);
	      	}
	    });
    });
}

function rinci_sub_bl(idskpd){    
    return new Promise(function(resolve, reject){    	
		relayAjax({
			url: config.sipd_url+'api/renja/rinci_sub_bl/list_by_id_skpd',                                    
			type: 'POST',	      				
			data: {            
				id_daerah: _token.daerah_id,				
				tahun: _token.tahun,
				id_skpd: idskpd,
				is_anggaran: global_is_anggaran
			},
			beforeSend: function (xhr) {			    
				xhr.setRequestHeader("X-API-KEY", x_api_key2());
				xhr.setRequestHeader("X-ACCESS-TOKEN", _token.token);  
			},
	      	success: function(rinci_sub_bl){
	      		return resolve(rinci_sub_bl);
	      	}
	    });
    });
}

function tag_bl(id_sub_bl){    
    return new Promise(function(resolve, reject){    	
		relayAjax({
			url: config.sipd_url+'api/renja/tag_bl/get_by_id_sub_bl',                                    
			type: 'POST',	      				
			data: {            
				id_daerah: _token.daerah_id,				
				tahun: _token.tahun,
				id_sub_bl: id_sub_bl,
				is_anggaran: global_is_anggaran
			},
			beforeSend: function (xhr) {			    
				xhr.setRequestHeader("X-API-KEY", x_api_key2());
				xhr.setRequestHeader("X-ACCESS-TOKEN", _token.token);  
			},
	      	success: function(tag_bl){
	      		return resolve(tag_bl);
	      	}
	    });
    });
}

function label_bl(id_sub_bl){    
    return new Promise(function(resolve, reject){    	
		relayAjax({
			url: config.sipd_url+'api/renja/label_bl/get_by_id_sub_bl',                                    
			type: 'POST',
			data: {
				id_daerah: _token.daerah_id,
				tahun: _token.tahun,
				id_sub_bl: id_sub_bl,
				is_anggaran: global_is_anggaran
			},
			beforeSend: function (xhr) {
				xhr.setRequestHeader("X-API-KEY", x_api_key2());
				xhr.setRequestHeader("X-ACCESS-TOKEN", _token.token);  
			},
	      	success: function(labelbl){
	      		return resolve(labelbl);
	      	}
	    });
    });
}

function subs_sub_bl(id_sub_bl){    
    return new Promise(function(resolve, reject){    	
		relayAjax({
			url: config.sipd_url+'api/renja/subs_sub_bl/list',                                    
			type: 'POST',	      				
			data: {            
					id_daerah: _token.daerah_id,				
					tahun: _token.tahun,
					id_sub_bl: id_sub_bl,
					is_anggaran: global_is_anggaran
				},
			beforeSend: function (xhr) {			    
				xhr.setRequestHeader("X-API-KEY", x_api_key2());
				xhr.setRequestHeader("X-ACCESS-TOKEN", _token.token);  
			},
	      	success: function(subs_sub_bl){
	      		return resolve(subs_sub_bl);
	      	}
	    });
    });
}

function ket_sub_bl(id_sub_bl){    
    return new Promise(function(resolve, reject){    	
		relayAjax({
			url: config.sipd_url+'api/renja/ket_sub_bl/list',                                    
			type: 'POST',	      				
			data: {            
					id_daerah: _token.daerah_id,				
					tahun: _token.tahun,
					id_sub_bl: id_sub_bl,
					is_anggaran: global_is_anggaran
				},
			beforeSend: function (xhr) {			    
				xhr.setRequestHeader("X-API-KEY", x_api_key2());
				xhr.setRequestHeader("X-ACCESS-TOKEN", _token.token);  
			},
	      	success: function(ket_sub_bl){
	      		return resolve(ket_sub_bl);
	      	}
	    });
    });
}

function dana_sub_bl(id_sub_bl){    
    return new Promise(function(resolve, reject){    	
		relayAjax({
			url: config.sipd_url+'api/renja/dana_sub_bl/get_by_id_sub_bl',                                    
			type: 'POST',	      				
			data: {            
				id_daerah: _token.daerah_id,				
				tahun: _token.tahun,
				id_sub_bl: id_sub_bl,
				is_anggaran: global_is_anggaran
			},
			beforeSend: function (xhr) {			    
				xhr.setRequestHeader("X-API-KEY", x_api_key2());
				xhr.setRequestHeader("X-ACCESS-TOKEN", _token.token);  
			},
	      	success: function(dana_sub_bl){
	      		return resolve(dana_sub_bl);
	      	}
	    });
    });
}

function detil_lokasi_bl(id_sub_bl){    
    return new Promise(function(resolve, reject){    	
		relayAjax({
			url: config.sipd_url+'api/renja/detil_lokasi_bl/get_by_id_sub_bl',                                    
			type: 'POST',	      				
			data: {            
				id_daerah: _token.daerah_id,				
				tahun: _token.tahun,
				id_sub_bl: id_sub_bl,
				is_anggaran: global_is_anggaran
			},
			beforeSend: function (xhr) {			    
				xhr.setRequestHeader("X-API-KEY", x_api_key2());
				xhr.setRequestHeader("X-ACCESS-TOKEN", _token.token);  
			},
	      	success: function(detil_lokasi_bl){
	      		return resolve(detil_lokasi_bl);
	      	}
	    });
    });
}

function capaian_bl(id_unit, id_skpd, id_sub_skpd, id_program, id_giat){    
    return new Promise(function(resolve, reject){    	
		relayAjax({
			url: config.sipd_url+'api/renja/capaian_bl/load_data',                                    
			type: 'POST',	      				
			data: {            
					id_daerah: _token.daerah_id,				
					tahun: _token.tahun,
					id_program: id_program,
					id_giat: id_giat,
					id_unit: id_unit,
					id_skpd: id_skpd,
					id_sub_skpd: id_sub_skpd,
					is_anggaran: global_is_anggaran
				},
			beforeSend: function (xhr) {			    
				xhr.setRequestHeader("X-API-KEY", x_api_key2());
				xhr.setRequestHeader("X-ACCESS-TOKEN", _token.token);  
			},
	      	success: function(capaian_bl){
	      		return resolve(capaian_bl);
	      	}
	    });
    });
}

//output sub giat
function output_bl(id_sub_bl){    
    return new Promise(function(resolve, reject){    	
		relayAjax({
			url: config.sipd_url+'api/renja/output_bl/get_by_id_sub_bl',                                    
			type: 'POST',	      				
			data: {            
					id_daerah: _token.daerah_id,				
					tahun: _token.tahun,
					id_sub_bl: id_sub_bl,
					is_anggaran: global_is_anggaran
				},
			beforeSend: function (xhr) {			    
				xhr.setRequestHeader("X-API-KEY", x_api_key2());
				xhr.setRequestHeader("X-ACCESS-TOKEN", _token.token);  
			},
	      	success: function(output_bl){
	      		return resolve(output_bl);
	      	}
	    });
    });
}

function get_master_label_kokab(tahun, iddaerah, id_label_kokab){
    return new Promise(function(resolve, reject){
		relayAjax({	      	
			url: config.sipd_url+'api/master/label_kokab/view/'+id_label_kokab+'/'+tahun+'/'+iddaerah,			
			type: 'GET',	      							
			contentType : 'application/json',
			beforeSend: function (xhr) {			    
				xhr.setRequestHeader("X-API-KEY", x_api_key2());
				xhr.setRequestHeader("X-ACCESS-TOKEN", _token.token);  
			},	
	      	success: function(data){
	      		return resolve(data);
	      	}
	    });
    });
}

function get_sumber_dana(tahun, id_dana){
    return new Promise(function(resolve, reject){
		relayAjax({	      	
			url: config.sipd_url+'api/master/sumber_dana/view/'+id_dana+'/'+tahun,			
			type: 'GET',	      							
			contentType : 'application/json',
			beforeSend: function (xhr) {			    
				xhr.setRequestHeader("X-API-KEY", x_api_key2());
				xhr.setRequestHeader("X-ACCESS-TOKEN", _token.token);  
			},	
	      	success: function(data){
	      		return resolve(data);
	      	}
	    });
    });
}

function getSumberDanaBelanja(substeks_all, kode_get_rinci_subtitle){
	return new Promise(function(resolve, reject){
		var data_array = [];
		for(var i in substeks_all){
			data_array.push({
				kelompok: i,
				data: substeks_all[i]
			});
		}
		var last = data_array.length-1;
		data_array.reduce(function(sequence, nextData){
            return sequence.then(function(current_data){
        		return new Promise(function(resolve_reduce, reject_reduce){
        			if(
						current_data.kelompok == ''
						|| current_data.kelompok == '_'
						|| current_data.kelompok == null
						|| !current_data.kelompok
					){
						substeks_all[current_data.kelompok].sumber_dana = {
							"id_subtitle":null,
							"subtitle_teks":"",
							"is_paket":1,
							"id_dana":null,
							"kode_dana":null,
							"nama_dana":null
						};
						resolve_reduce(nextData);
					}else{
						var formDataCustom = new FormData();
						formDataCustom.append('_token', tokek);
						formDataCustom.append('v1bnA1m', v1bnA1m);
						formDataCustom.append('DsK121m', Curut("id_subtitle=0&subs_teks="+encodeURIComponent(current_data.kelompok)));
						relayAjax({
							url: kode_get_rinci_subtitle+'&subs_teks='+current_data.kelompok,
							type: 'post',
					        data: formDataCustom,
					        processData: false,
					        contentType: false,
							success: function(data){
								var subs_teks = this.url.split('&subs_teks=')[1];
								substeks_all[current_data.kelompok].sumber_dana = data;
								resolve_reduce(nextData);
							}
						});
					}
        		})
                .catch(function(e){
                    console.log(e);
                    return Promise.resolve(nextData);
                });
            })
            .catch(function(e){
                console.log(e);
                return Promise.resolve(nextData);
        	});
        }, Promise.resolve(data_array[last]))
        .then(function(data_last){
        	return resolve(substeks_all);
        });
	});
}

function getDetailRin(id_unit, kode_sbl, idbelanjarinci, nomor_lampiran, kode_get_rka){
	return new Promise(function(resolve, reject){
		if(!kode_get_rka && !config.sipd_private){
			if(typeof resolve_get_url == 'undefined'){
				window.resolve_get_url = {};
			}
			resolve_get_url[idbelanjarinci] = resolve;
			var data_send = { 
				action: 'get_data_rka',
				api_key: config.api_key,
				tahun_anggaran: config.tahun_anggaran,
				kode_sbl: kode_sbl,
				idbelanjarinci: idbelanjarinci
			};
			var data = {
			    message:{
			        type: "get-url",
			        content: {
					    url: config.url_server_lokal,
					    type: 'post',
					    data: data_send,
		    			return: true
					}
			    }
			};
			chrome.runtime.sendMessage(data, function(response) {
			    console.log('responeMessage', response);
			});
		}else{
			getKeyCariRinc(kode_get_rka, id_unit, kode_sbl, idbelanjarinci).then(function(kode_get_rka){
				getToken().then(function(_token){
					relayAjax({
						// url: config.sipd_url+'daerah/main/'+get_type_jadwal()+'/belanja/'+config.tahun_anggaran+'/rinci/cari-rincian/'+config.id_daerah+'/'+id_unit,
						url: config.sipd_url+'daerah/main?'+kode_get_rka,
						type: 'POST',
						data: formData,
						processData: false,
						contentType: false,
						success: function(rinci){
							if(nomor_lampiran == 5){
								getProv(id_unit, rincsub[kode_sbl].lru4).then(function(prov){
									if(prov[rinci.id_prop_penerima]){
										rinci.nama_prop = prov[rinci.id_prop_penerima].nama;
										getKab(id_unit, rinci.id_prop_penerima, rincsub[kode_sbl].lru5).then(function(kab){
											if(kab[rinci.id_kokab_penerima]){
												rinci.nama_kab = kab[rinci.id_kokab_penerima].nama;
												getKec(id_unit, rinci.id_prop_penerima, rinci.id_kokab_penerima, rincsub[kode_sbl].lru6).then(function(kec){
													if(kec[rinci.id_camat_penerima]){
														rinci.nama_kec = kec[rinci.id_camat_penerima].nama;
														getKel(id_unit, rinci.id_prop_penerima, rinci.id_kokab_penerima, rinci.id_camat_penerima, rincsub[kode_sbl].lru7).then(function(kel){
															if(kel[rinci.id_lurah_penerima]){
																rinci.nama_kel = kel[rinci.id_lurah_penerima].nama;
																return resolve(rinci);
															}else{
																return resolve(rinci);
															}
														});
													}else{
														return resolve(rinci);
													}
												});
											}else{
												return resolve(rinci);
											}
										});
									}else{
										return resolve(rinci);
									}
								});
							}else{
								return resolve(rinci);
							}
						},
						error: function(e){
							return resolve(false)
						}
					});
				});
			});
		}
	});
}

function proses_setting_kegiatan(tipe_task, sigkron_sub_keg=false){
	var data_selected = [];
	jQuery('#table-extension tbody tr input[type="checkbox"]').map(function(i, b){
		var cek = jQuery(b).is(':checked');
		if(cek){
			var id = jQuery(b).val();
			data_selected.push(rka_all[id]);
		}
	});
	if(data_selected.length >= 1){
		if(tipe_task == 'validasi-sub-kegiatan'){
			var seen_units = {};
			data_selected = data_selected.filter(function(item){
				if(!item) return false;
				if(item.is_parent_summary && item.child_units_list && item.child_units_list.length > 0){
					return false;
				}
				var unit_id = item.id_unit || item.id_skpd;
				if(seen_units[unit_id]) return false;
				seen_units[unit_id] = true;
				return true;
			});
			if(data_selected.length === 0){
				alert('Pilih data unit/SKPD terlebih dahulu!');
				return;
			}
		}
		console.log('data_selected', data_selected);
		if(confirm('Apakah anda yakin melakukan ini? data lama akan diupdate dengan data terbaru.')){
			if(
				(
					tipe_task == 'buka-tambah-kegiatan'
					&& sigkron_sub_keg
				)
				|| tipe_task == 'hapus-sub-kegiatan'
			){
				var id_jadwal = prompt('Masukan ID jadwal! Isikan kata "terbaru" jika ingin menarik data dari jadwal terbuka. Biarkan kosong jika ingin menarik data dari jadwal terkunci yang terakhir.');
			}
			show_loading();
			var validasi_errors = [];
			var last = data_selected.length-1;
			data_selected.reduce(function(sequence, nextData){
	            return sequence.then(function(current_data){
	        		return new Promise(function(resolve_reduce, reject_reduce){
						if(tipe_task == 'kunci-tambah-kegiatan'){
							update_kunci_tambah_giat(current_data, 1)
							.then(function(){
								resolve_reduce(nextData);
							});
						}else if(tipe_task == 'buka-tambah-kegiatan'){
							update_kunci_tambah_giat(current_data, 0)
							.then(function(){
								if(!sigkron_sub_keg){
									resolve_reduce(nextData);
								}else{
									window.idunitskpd = current_data.id_skpd;
									get_renja_lokal(true, false, id_jadwal)
									.then(function(){
										resolve_reduce(nextData);
									});
								}
							});
						}else if(tipe_task == 'hapus-sub-kegiatan'){
							window.idunitskpd = current_data.id_skpd;
							get_renja_lokal(true, true, id_jadwal)
							.then(function(sub_keg_exist){
								resolve_reduce(nextData);
							});
						}else if(tipe_task == 'kunci-kegiatan'){
							update_kunci_belanja_unit(current_data, 1)
							.then(function(){
								resolve_reduce(nextData);
							});
						}else if(tipe_task == 'validasi-sub-kegiatan'){
							validasi_pagu(current_data)
							.then(function(res){
								var isError = !res
									|| typeof res === 'string'
									|| res.status === 'error'
									|| res.success === false
									|| res.error;
								if(isError){
									var errMsg = typeof res === 'string'
										? res
										: (res && (res.message || res.msg || JSON.stringify(res))) || 'Unknown error';
									validasi_errors.push(current_data.nama_skpd + ': ' + errMsg);
								}
								resolve_reduce(nextData);
							});
						}else if(tipe_task == 'buka-kegiatan'){
							update_kunci_belanja_unit(current_data, 0)
							.then(function(){
								resolve_reduce(nextData);
							});
						}
	        		})
	                .catch(function(e){
	                    console.log(e);
	                    return Promise.resolve(nextData);
	                });
	            })
	            .catch(function(e){
	                console.log(e);
	                return Promise.resolve(nextData);
	            });
	        }, Promise.resolve(data_selected[last]))
	        .then(function(data_last){
				run_script('hide_modal');
				if(validasi_errors.length > 0){
					alert('Proses selesai dengan error pada beberapa SKPD:\n\n' + validasi_errors.join('\n') + '\n\nCek Console browser untuk detail respons API.');
				}else{
	        		alert('Berhasil proses data!');
				}
				hide_loading();
	        });
		}		
	}else{
		alert('Pilih data dulu!');
	}
}

function update_kunci_tambah_giat(units, kunci_tambah_giat) {
	return new Promise(function(resolve, reject){
		relayAjax({
			url: config.sipd_url+'api/renja/setup_unit/update_kunci_tambah_giat_unit',
			type: 'POST',
			data: {
				id_daerah: _token.daerah_id,				
				tahun: _token.tahun,
				kunci_tambah_giat: kunci_tambah_giat,
				id_unit: units.id_skpd,
				id_user_log: _token.user_id,
				id_daerah_log: _token.daerah_id
			},
			beforeSend: function (xhr) {			    
				xhr.setRequestHeader("X-API-KEY", x_api_key2());
				xhr.setRequestHeader("X-ACCESS-TOKEN", _token.token);  
			},
			success: function(html){
				return resolve();
			}
		});
	})
}

function update_kunci_belanja_unit(units, kunci_bl) {
	return new Promise(function(resolve, reject){
		relayAjax({
			url: config.sipd_url+'api/renja/sub_bl/update_kunci_belanja_unit',
			type: 'POST',
			data: {
				id_daerah: _token.daerah_id,				
				tahun: _token.tahun,
				kunci_bl: kunci_bl,
				id_unit: units.id_skpd,
				id_user_log: _token.user_id,
				id_daerah_log: _token.daerah_id
			},
			beforeSend: function (xhr) {			    
				xhr.setRequestHeader("X-API-KEY", x_api_key2());
				xhr.setRequestHeader("X-ACCESS-TOKEN", _token.token);  
			},
			success: function(html){
				return resolve();
			}
		});
	})
}

function get_setup_unit(units) {
	return new Promise(function(resolve, reject){
		relayAjax({
			url: config.sipd_url+'api/renja/setup_unit/find_by_id_unit',
			type: 'POST',
			data: {
				tahun: _token.tahun,
				id_daerah: _token.daerah_id,				
				id_unit: units.id_skpd
			},
			beforeSend: function (xhr) {			    
				xhr.setRequestHeader("X-API-KEY", x_api_key2());
				xhr.setRequestHeader("X-ACCESS-TOKEN", _token.token);  
			},
			success: function(res){
				return resolve(res);
			}
		});
	})
}

function get_label_kokab(id_label_kokab){
    return new Promise(function(resolve, reject){
		relayAjax({	      				
			url: config.sipd_url+'api/master/label_kokab/view/'+id_label_kokab+'/'+_token.tahun+'/'+_token.daerah_id,			
			type: 'GET',	      				
			processData: false,
			contentType : 'application/json',
			beforeSend: function (xhr) {			    
				xhr.setRequestHeader("X-API-KEY", x_api_key2());
				xhr.setRequestHeader("X-ACCESS-TOKEN", _token.token);  
			},	
	      	success: function(label_kokab){
	      		return resolve(label_kokab);
	      	}
	    });
    });
}

function get_label_prov(id_label_prov){
	return new Promise(function(resolve, reject){
		relayAjax({	      				
			url: config.sipd_url+'api/master/label_prov/view/'+id_label_prov+'/'+_token.tahun+'/'+_token.id_prop,
			type: 'GET',			
			processData: false,
			contentType : 'application/json',
			beforeSend: function (xhr) {			    
				xhr.setRequestHeader("X-API-KEY", x_api_key2());
				xhr.setRequestHeader("X-ACCESS-TOKEN", _token.token);  
			},	
			success: function(label_prov){
				return resolve(label_prov);
			}
		});
	});
}

function get_label_pusat(id_label_pusat){
	return new Promise(function(resolve, reject){
		relayAjax({	      				
			url: config.sipd_url+'api/master/label_pusat/view/'+id_label_pusat+'/'+_token.tahun+'/'+_token.id_prop,
			type: 'GET',	      				
			processData: false,
			contentType : 'application/json',
			beforeSend: function (xhr) {			    
				xhr.setRequestHeader("X-API-KEY", x_api_key2());
				xhr.setRequestHeader("X-ACCESS-TOKEN", _token.token);  
			},	
			success: function(label_pusat){
				return resolve(label_pusat);
			}
		});
	});
}

function getuserbytoken(){    
    return new Promise(function(resolve, reject){ 		
		relayAjax({
			url: config.sipd_url+'api/master/user/getuserbytoken',                                    
			type: 'GET',
			cache: true,
			beforeSend: function (xhr) {
			    xhr.setRequestHeader("authorization", "Bearer "+_token.token+'|'+_token.daerah_id+'|'+_token.user_id);
			    xhr.setRequestHeader("x-api-key", x_api_key2());
			    xhr.setRequestHeader("accept", 'application/json, text/plain, */*');
			},
	      	success: function(getuserbytoken){
	      		return resolve(getuserbytoken);
	      	}
	    });
    });
}

function get_rinci_sub_bl(idunit, id_sub_bl){    
    return new Promise(function(resolve, reject){    	
		get_rinci_sub_bl_v1(id_sub_bl).then(function(items){
			resolve({ data: items });
		}).catch(function(e){
			resolve({ data: [] });
		});
    });
}

function get_ket_sub_bl(id_ket_sub_bl, nama_ket_sub_bl){    
    return new Promise(function(resolve, reject){
    	if(typeof global_ket_sub_bl == 'undefined'){
    		window.global_ket_sub_bl = {};
    	}
    	if(!global_ket_sub_bl[id_ket_sub_bl]){
			relayAjax({
				url: config.sipd_url+'api/renja/ket_sub_bl/find_by_id_list',                                    
				type: 'POST',	      				
				data: {            
						id_daerah: _token.daerah_id,				
						tahun: _token.tahun,
						__id_ket_sub_bl_list: '['+id_ket_sub_bl+']',
						is_anggaran: global_is_anggaran
					},
				beforeSend: function (xhr) {			    
					xhr.setRequestHeader("X-API-KEY", x_api_key2());
					xhr.setRequestHeader("X-ACCESS-TOKEN", _token.token);  
				},
		      	success: function(ket_sub_bl){
					if(ket_sub_bl.data.length > 0){
						ket_sub_bl.data[0].ket_bl_teks = '[-] '+ket_sub_bl.data[0].ket_bl_teks;
						nama_ket_sub_bl = ket_sub_bl.data[0].ket_bl_teks;
					}
    				pesan_loading('get_ket_sub_bl id_ket_sub_bl='+id_ket_sub_bl+' nama_ket_sub_bl='+nama_ket_sub_bl);
		      		global_ket_sub_bl[id_ket_sub_bl] = ket_sub_bl;
		      		return resolve(ket_sub_bl);
		      	}
		    });
		}else{
		    return resolve(global_ket_sub_bl[id_ket_sub_bl]);
    	}
    });
}

function get_subs_sub_bl(id_subs_sub_bl, nama_subs_sub_bl){    
    return new Promise(function(resolve, reject){
    	if(typeof global_subs_sub_bl == 'undefined'){
    		window.global_subs_sub_bl = {};
    	}
    	if(!global_subs_sub_bl[id_subs_sub_bl]){
			relayAjax({
				url: config.sipd_url+'api/renja/subs_sub_bl/find_by_id_list',                                    
				type: 'POST',	      				
				data: {            
						id_daerah: _token.daerah_id,				
						tahun: _token.tahun,
						__id_subs_sub_bl_list: '['+id_subs_sub_bl+']',
						is_anggaran: global_is_anggaran
					},
				beforeSend: function (xhr) {			    
					xhr.setRequestHeader("X-API-KEY", x_api_key2());
					xhr.setRequestHeader("X-ACCESS-TOKEN", _token.token);  
				},
		      	success: function(subs_sub_bl){
		      		if(subs_sub_bl.data.length > 0){
		      			subs_sub_bl.data[0].subs_bl_teks = '[#] '+subs_sub_bl.data[0].subs_bl_teks;
		      			nama_subs_sub_bl = subs_sub_bl.data[0].subs_bl_teks;
		      		}
    				pesan_loading('get_subs_sub_bl id_subs_sub_bl='+id_subs_sub_bl+' nama_subs_sub_bl='+nama_subs_sub_bl);
		      		global_subs_sub_bl[id_subs_sub_bl] = subs_sub_bl;
		      		return resolve(subs_sub_bl);
		      	}
		    });
		}else{
		    return resolve(global_subs_sub_bl[id_subs_sub_bl]);
    	}
    });
}


function singkron_master_cse(val){
	jQuery('#wrap-loading').show();
	console.log('val', val);
	if(typeof rincsub == 'undefined'){
		window.rincsub = {};
	}
	
	if(val == 'penerima_bantuan'){
		getDetailPenerima().then(function(_data){
			var data_profile = { 
				action: 'singkron_penerima_bantuan',
				tahun_anggaran: _token.tahun,
				type: 'ri',
				api_key: config.api_key,
				profile : {}
			};
			console.log('data penerima', _data.data);
			_data.data.map(function(profile, i){
				data_profile.profile[i] = {};
				data_profile.profile[i].alamat_teks = profile.alamat_teks;
				data_profile.profile[i].id_profil = profile.id_profil;
				data_profile.profile[i].jenis_penerima = profile.jenis_penerima;
				data_profile.profile[i].nama_teks = profile.nama_teks;
			});
			var data = {
			    message:{
			        type: "get-url",
			        content: {
					    url: config.url_server_lokal,
					    type: 'post',
					    data: data_profile,
		    			return: true
					}
			    }
			};
			chrome.runtime.sendMessage(data, function(response) {
			    console.log('responeMessage', response);
			});
		});
	}else if(val == 'alamat'){		
		// var id_unit = 0;
		getProv().then(function(prov){
			var data_alamat = { 
				action: 'singkron_alamat',
				tahun_anggaran: _token.tahun,
				type: 'ri',
				api_key: config.api_key,
				alamat : {}
			};
			var check_id_daerah_is_prov = false;
			var data_prov_map = [];
			console.log('data prov', prov.data);
			for(var i in prov.data){				
					
						if(i != 'kab'){
							data_alamat.alamat[i] = {};
							data_alamat.alamat[i].nama = prov.data[i].nama_daerah;
							data_alamat.alamat[i].id_alamat = prov.data[i].id_daerah;
							data_alamat.alamat[i].id_prov = '';
							data_alamat.alamat[i].id_kab = '';
							data_alamat.alamat[i].id_kec = '';
							data_alamat.alamat[i].is_prov = 1;
							data_alamat.alamat[i].is_kab = '';
							data_alamat.alamat[i].is_kec = '';
							data_alamat.alamat[i].is_kel = '';
							data_prov_map.push(data_alamat.alamat[i]);
							if(_token.daerah_id == prov.data[i].id_daerah){
								check_id_daerah_is_prov = _token.daerah_id;
							}
						}
													
			}
			var data_prov = {
			    message:{
			        type: "get-url",
			        content: {
					    url: config.url_server_lokal,
					    type: 'post',
					    data: data_alamat,
		    			return: false
					}
			    }
			};
			chrome.runtime.sendMessage(data_prov, function(response) {
			    console.log('responeMessage', response);
			});
			var last = data_prov_map.length-1;
			data_prov_map.reduce(function(sequence, nextData){
                return sequence.then(function(current_data){
                	return new Promise(function(resolve_reduce, reject_reduce){
                		if(
                			check_id_daerah_is_prov
                			&& check_id_daerah_is_prov != current_data.id_alamat
                		){
                			return resolve_reduce(nextData);
                		}
                		console.log('current_data', current_data);
						getKab(current_data.id_alamat).then(function(kab){
							console.log('kab', kab.data);
							var check_id_daerah_is_kab = false;
							var data_alamat_kab = { 
								action: 'singkron_alamat',
								tahun_anggaran: _token.tahun,
								type: 'ri',
								api_key: config.api_key,
								alamat : {}
							};
							var data_kab_map = [];
							for(var j in kab.data){
								if(j != 'kec' && j != 0){
									data_alamat_kab.alamat[j] = {};
									data_alamat_kab.alamat[j].nama = kab.data[j].nama_daerah;
									data_alamat_kab.alamat[j].id_alamat = kab.data[j].id_daerah;
									data_alamat_kab.alamat[j].id_prov = current_data.id_alamat;
									data_alamat_kab.alamat[j].id_kab = '';
									data_alamat_kab.alamat[j].id_kec = '';
									data_alamat_kab.alamat[j].is_prov = '';
									data_alamat_kab.alamat[j].is_kab = 1;
									data_alamat_kab.alamat[j].is_kec = '';
									data_alamat_kab.alamat[j].is_kel = '';
									data_kab_map.push(data_alamat_kab.alamat[j]);
			                		if(
			                			!check_id_daerah_is_prov
			                			&& _token.daerah_id == kab.data[j].id_daerah
			                		){
			                			check_id_daerah_is_kab = kab.data[j].id_daerah;
			                		}
								}
							}
							var data_kab = {
							    message:{
							        type: "get-url",
							        content: {
									    url: config.url_server_lokal,
									    type: 'post',
									    data: data_alamat_kab,
						    			return: false
									}
							    }
							};
							chrome.runtime.sendMessage(data_kab, function(response) {
							    console.log('responeMessage', response);
							});
							console.log('check_id_daerah_is_kab, check_id_daerah_is_prov', check_id_daerah_is_kab, check_id_daerah_is_prov);
							var last2 = data_kab_map.length-1;
							data_kab_map.reduce(function(sequence2, nextData2){
	                			return sequence2.then(function(current_data2){
                					return new Promise(function(resolve_reduce2, reject_reduce2){                						
										if(
                							!check_id_daerah_is_prov
                							&& (
                								!check_id_daerah_is_kab
                								|| check_id_daerah_is_kab != current_data2.id_alamat
                							)
                						){
                							return resolve_reduce2(nextData2);
                						}
										
                						console.log('current_data2', current_data2);
										getKec(current_data2.id_alamat).then(function(kec){
											var data_alamat_kec = { 
												action: 'singkron_alamat',
												tahun_anggaran: _token.tahun,
												type: 'ri',
												api_key: config.api_key,
												alamat : {}
											};
											console.log('data_kec_map', kec);
											var data_kec_map = [];
											for(var k in kec.data){
												if(k != 'kel' && k != 0){
													data_alamat_kec.alamat[k] = {};
													data_alamat_kec.alamat[k].nama = kec.data[k].camat_teks;
													data_alamat_kec.alamat[k].id_alamat = kec.data[k].id_camat;
													data_alamat_kec.alamat[k].id_prov = current_data2.id_prov;
													data_alamat_kec.alamat[k].id_kab = current_data2.id_alamat;
													data_alamat_kec.alamat[k].id_kec = '';
													data_alamat_kec.alamat[k].is_prov = '';
													data_alamat_kec.alamat[k].is_kab = '';
													data_alamat_kec.alamat[k].is_kec = 1;
													data_alamat_kec.alamat[k].is_kel = '';
													data_kec_map.push(data_alamat_kec.alamat[k]);
												}
											}
											var data_kec = {
											    message:{
											        type: "get-url",
											        content: {
													    url: config.url_server_lokal,
													    type: 'post',
													    data: data_alamat_kec,
										    			return: false
													}
											    }
											};
											chrome.runtime.sendMessage(data_kec, function(response) {
											    console.log('responeMessage', response);
											});
											var last3 = data_kec_map.length-1;
											data_kec_map.reduce(function(sequence3, nextData3){
					                			return sequence3.then(function(current_data3){
				                					return new Promise(function(resolve_reduce3, reject_reduce3){
                										console.log('current_data3', current_data3);
														getKel(current_data3.id_alamat).then(function(kel){
															var data_alamat_kel = { 
																action: 'singkron_alamat',
																tahun_anggaran: _token.tahun,
																type: 'ri',
																api_key: config.api_key,	
																alamat : {}
															};
															for(var l in kel.data){
																if(l != 0){
																	data_alamat_kel.alamat[l] = {};
																	data_alamat_kel.alamat[l].nama = kel.data[l].lurah_teks;
																	data_alamat_kel.alamat[l].id_alamat = kel.data[l].id_lurah;
																	data_alamat_kel.alamat[l].id_prov = current_data3.id_prov;
																	data_alamat_kel.alamat[l].id_kab = current_data3.id_kab;
																	data_alamat_kel.alamat[l].id_kec = current_data3.id_alamat;
																	data_alamat_kel.alamat[l].is_prov = '';
																	data_alamat_kel.alamat[l].is_kab = '';
																	data_alamat_kel.alamat[l].is_kec = '';
																	data_alamat_kel.alamat[l].is_kel = 1;
																}
															}
															var data_kel = {
															    message:{
															        type: "get-url",
															        content: {
																	    url: config.url_server_lokal,
																	    type: 'post',
																	    data: data_alamat_kel,
														    			return: false
																	}
															    }
															};
															chrome.runtime.sendMessage(data_kel, function(response) {
															    console.log('responeMessage', response);
															});
															resolve_reduce3(nextData3);
														});
													});
												})
								                .catch(function(e){
								                    console.log(e);
								                    return Promise.resolve(nextData3);
								                });
							                }, Promise.resolve(data_kec_map[last3]))
								            .then(function(data_last){
								            	return resolve_reduce2(nextData2);
								            });
										});
									})
					                .catch(function(e){
					                    console.log(e);
					                    return Promise.resolve(nextData2);
					                });
								})
				                .catch(function(e){
				                    console.log(e);
				                    return Promise.resolve(nextData2);
				                });
				            }, Promise.resolve(data_kab_map[last2]))
				            .then(function(data_last){
				            	return resolve_reduce(nextData);
				            });
						});
					})
                    .catch(function(e){
                        console.log(e);
                        return Promise.resolve(nextData);
                    });
                })
                .catch(function(e){
                    console.log(e);
                    return Promise.resolve(nextData);
                });
            }, Promise.resolve(data_prov_map[last]))
            .then(function(data_last){
            	alert('Berhasil simpan data master Alamat!');
				jQuery('#wrap-loading').hide();
            });
		});
	}else{
		jQuery('#wrap-loading').hide();
	}
}

function getDetailPenerima(){    
    return new Promise(function(resolve, reject){    	
		relayAjax({
			url: config.sipd_url+'api/master/profil_user/list_for_penerima_bantuan',                               
			type: 'POST',	      				
			data: {				
				id_daerah: _token.daerah_id,
				tahun: _token.tahun
			},
			beforeSend: function (xhr) {			    
				xhr.setRequestHeader("X-API-KEY", x_api_key2());
				xhr.setRequestHeader("X-ACCESS-TOKEN", _token.token);  
			},
	      	success: function(prov){
	      		return resolve(prov);
	      	}
	    });
    });
}

function getProv(){    
    return new Promise(function(resolve, reject){    	
		relayAjax({
			url: config.sipd_url+'api/master/provinsi/findlistpusat',                               
			type: 'POST',	      				
			data: {				
				tipe: 'prov'
			},
			beforeSend: function (xhr) {			    
				xhr.setRequestHeader("X-API-KEY", x_api_key2());
				xhr.setRequestHeader("X-ACCESS-TOKEN", _token.token);  
			},
	      	success: function(prov){
	      		return resolve(prov);
	      	}
	    });
    });
}

function getKab(iddaerah){    
    return new Promise(function(resolve, reject){    	
		relayAjax({
			url: config.sipd_url+'api/master/kabkot/findlist ',                               
			type: 'POST',	      				
			data: {				
				id_daerah: iddaerah,
				tahun: _token.tahun
			},
			beforeSend: function (xhr) {			    
				xhr.setRequestHeader("X-API-KEY", x_api_key2());
				xhr.setRequestHeader("X-ACCESS-TOKEN", _token.token);  
			},
	      	success: function(kab){
	      		return resolve(kab);
	      	}
	    });
    });
}

function getKec(iddaerah){    
    return new Promise(function(resolve, reject){    	
		relayAjax({
			url: config.sipd_url+'api/master/kecamatan/list_by_kotkab_and_tahun',                               
			type: 'POST',	      				
			data: {				
				id_kab_kota: iddaerah,
				tahun: _token.tahun,
				length: 1000
			},
			beforeSend: function (xhr) {			    
				xhr.setRequestHeader("X-API-KEY", x_api_key2());
				xhr.setRequestHeader("X-ACCESS-TOKEN", _token.token);  
			},
	      	success: function(kab){
	      		return resolve(kab);
	      	}
	    });
    });
}

function getKel(iddaerah){    
    return new Promise(function(resolve, reject){    	
		relayAjax({
			url: config.sipd_url+'api/master/kelurahan/list_by_kecamatan_and_tahun',                               
			type: 'POST',	      				
			data: {				
				id_camat: iddaerah,
				tahun: _token.tahun,
				length: 1000
			},
			beforeSend: function (xhr) {			    
				xhr.setRequestHeader("X-API-KEY", x_api_key2());
				xhr.setRequestHeader("X-ACCESS-TOKEN", _token.token);  
			},
	      	success: function(kab){
	      		return resolve(kab);
	      	}
	    });
    });
}

function get_hasil(opsi){    
    return new Promise(function(resolve, reject){
		jQuery.ajax({
			url: config.sipd_url+'api/renja/hasil_bl/load_data',                               
			type: 'POST',	      				
			data: {
				tahun: opsi.tahun,
				id_daerah: opsi.id_daerah,
				id_program: opsi.id_program,
				id_giat: opsi.id_giat,
				id_unit: opsi.id_unit,
				id_skpd: opsi.id_skpd,
				id_sub_skpd: opsi.id_sub_skpd,
				is_anggaran: global_is_anggaran
			},
			beforeSend: function (xhr) {			    
				xhr.setRequestHeader("X-API-KEY", x_api_key2());
				xhr.setRequestHeader("X-ACCESS-TOKEN", _token.token);  
			},
	      	success: function(ret){
	      		return resolve(ret);
	      	},
	      	error: function(ret){
	      		return resolve(false);
	      	}
	    });
    });
}

function get_label_pusat(id_skpd){    
    return new Promise(function(resolve, reject){
    	if(typeof global_label_pusat == 'undefined'){
			relayAjax({
				url: config.sipd_url+'api/master/label_pusat/find',                               
				type: 'POST',	      				
				data: {				
					id_skpd: id_skpd,
					tahun: _token.tahun,
					id_daerah: _token.daerah_id,
					'search[value]': ''
				},
				beforeSend: function (xhr) {			    
					xhr.setRequestHeader("X-API-KEY", x_api_key2());
					xhr.setRequestHeader("X-ACCESS-TOKEN", _token.token);  
				},
		      	success: function(ret){
		      		global_label_pusat = ret;
		      		return resolve(global_label_pusat);
		      	}
		    });
    	}else{
      		return resolve(global_label_pusat);
    	}
    });
}

// get detail indikator kegiatan
function output_giat(opsi){
	return new Promise(function(resolve, reject){
		relayAjax({
			url: config.sipd_url+'api/renja/output_giat/load_data',						
			type: 'POST',
			data: {
				tahun: _token.tahun,
				id_daerah: _token.daerah_id,
				id_program: opsi.id_program,
				id_giat: opsi.id_giat,
				id_unit: opsi.id_unit,
				id_skpd: opsi.id_skpd,
				id_sub_skpd: opsi.id_sub_skpd,
				is_anggaran: global_is_anggaran
			},
			beforeSend: function (xhr) {			    
				xhr.setRequestHeader("X-API-KEY", x_api_key2());
				xhr.setRequestHeader("X-ACCESS-TOKEN", _token.token);  
			},						
			success: function(subkeg){
				return resolve(subkeg);
			}
		});
	});
}

// get kelompok belanja
function sasaran_giat(opsi){
	return new Promise(function(resolve, reject){
		jQuery.ajax({
			url: config.sipd_url+'api/renja/bl/load_data',						
			type: 'POST',	      				
			data: {            
				tahun: _token.tahun,
				id_daerah: _token.daerah_id,
				id_program: opsi.id_program,
				id_giat: opsi.id_giat,
				id_unit: opsi.id_unit,
				id_skpd: opsi.id_skpd,
				id_sub_skpd: opsi.id_sub_skpd,
				is_anggaran: global_is_anggaran
			},
			beforeSend: function (xhr) {			    
				xhr.setRequestHeader("X-API-KEY", x_api_key2());
				xhr.setRequestHeader("X-ACCESS-TOKEN", _token.token);  
			},						
			success: function(subkeg){
				return resolve(subkeg);
			},
			error: function(e){
				console.log(e);
				return resolve({});
			}
		});
	});
}

// get rincian 
function detail_rincian_sub_bl(opsi){
	return new Promise(function(resolve, reject){
		pesan_loading('Get detail rincian komponen "'+opsi.nama_komponen+'" '+opsi.spek_komponen);
		relayAjax({
			url: config.sipd_url+'api/renja/rinci_sub_bl/view/'+opsi.id_rinci_sub_bl,						
			type: 'POST',	      				
			data: {
				tahun: _token.tahun,
				id_daerah: _token.daerah_id,
				id_sub_bl: opsi.id_sub_bl,
				is_anggaran: global_is_anggaran
			},
			beforeSend: function (xhr) {			    
				xhr.setRequestHeader("X-API-KEY", x_api_key2());
				xhr.setRequestHeader("X-ACCESS-TOKEN", _token.token);  
			},
			success: function(res){
				return resolve(res);
			}
		});
	});
}

// get rincian 
function detail_penerima_bantuan(opsi){
	return new Promise(function(resolve, reject){
		relayAjax({
			url: config.sipd_url+'api/renja/penerima_bantuan/view_by_id_rinci_sub_bl/'+opsi.id_rinci_sub_bl,						
			type: 'POST',	      				
			data: {
				tahun: _token.tahun,
				id_daerah: _token.daerah_id,
				is_anggaran: global_is_anggaran
			},
			beforeSend: function (xhr) {			    
				xhr.setRequestHeader("X-API-KEY", x_api_key2());
				xhr.setRequestHeader("X-ACCESS-TOKEN", _token.token);  
			},
			success: function(res){
				return resolve(res);
			}
		});
	});
}

// get detail daerah
function detail_daerah(opsi){
	return new Promise(function(resolve, reject){
		if(typeof global_detail_daerah == 'undefined'){
			window.global_detail_daerah = {};
		}
		if(!global_detail_daerah[opsi.id_daerah]){
			pesan_loading("Get detail daerah id_daerah="+opsi.id_daerah);
			relayAjax({
				url: config.sipd_url+'api/master/daerah/view/'+opsi.id_daerah,
				beforeSend: function (xhr) {			    
					xhr.setRequestHeader("X-API-KEY", x_api_key2());
					xhr.setRequestHeader("X-ACCESS-TOKEN", _token.token);  
				},
				success: function(res){
					global_detail_daerah[opsi.id_daerah] = res;
					return resolve(res);
				}
			});
		}else{
			return resolve(global_detail_daerah[opsi.id_daerah]);
		}
	});
}

// get detail kecamatan
function detail_kecamatan(opsi){
	return new Promise(function(resolve, reject){
		if(typeof global_detail_kecamatan == 'undefined'){
			window.global_detail_kecamatan = {};
		}
		if(!global_detail_kecamatan[opsi.tahun+'-'+opsi.id_camat]){
			pesan_loading("Get detail kecamatan id="+opsi.id_camat+' tahun='+opsi.tahun);
			relayAjax({
				url: config.sipd_url+'api/master/kecamatan/view/'+opsi.tahun+'/'+opsi.id_camat,
				beforeSend: function (xhr) {			    
					xhr.setRequestHeader("X-API-KEY", x_api_key2());
					xhr.setRequestHeader("X-ACCESS-TOKEN", _token.token);  
				},
				success: function(res){
					global_detail_kecamatan[opsi.tahun+'-'+opsi.id_camat] = res;
					return resolve(res);
				}
			});
		}else{
			return resolve(global_detail_kecamatan[opsi.tahun+'-'+opsi.id_camat]);
		}
	});
}

// get detail kelurahan
function detail_kelurahan(opsi){
	return new Promise(function(resolve, reject){
		if(typeof global_detail_kelurahan == 'undefined'){
			window.global_detail_kelurahan = {};
		}
		if(!global_detail_kelurahan[opsi.tahun+'-'+opsi.id_lurah]){
			pesan_loading("Get detail kelurahan id="+opsi.id_lurah+' tahun='+opsi.tahun);
			relayAjax({
				url: config.sipd_url+'api/master/kelurahan/view/'+opsi.tahun+'/'+opsi.id_lurah,
				beforeSend: function (xhr) {			    
					xhr.setRequestHeader("X-API-KEY", x_api_key2());
					xhr.setRequestHeader("X-ACCESS-TOKEN", _token.token);  
				},
				success: function(res){
					global_detail_kelurahan[opsi.tahun+'-'+opsi.id_lurah] = res;
					return resolve(res);
				}
			});
		}else{
			return resolve(global_detail_kelurahan[opsi.tahun+'-'+opsi.id_lurah]);
		}
	});
}