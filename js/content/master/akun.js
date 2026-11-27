function singkron_akun_ke_lokal(){
	if(confirm('Apakah anda yakin melakukan ini? data lama akan diupdate dengan data terbaru.')){
		show_loading();
		get_rekening_all()
		.then(function(data){
			var items = (data && Array.isArray(data.data)) ? data.data : [];
			if(items.length === 0){
				hide_loading();
				return alert('Data Akun kosong atau gagal diambil!');
			}
			pesan_loading('Simpan ' + items.length + ' data Akun Belanja ke DB Lokal!');
			var data_akun = { 
				action: 'singkron_akun_belanja',
				type: 'ri',
				tahun_anggaran: _token.tahun,
				api_key: config.api_key,
				akun : {}
			};
			var _length = 250;
			var data_all = [];
			var data_temp = [];
			items.map(function(akun, i){
				var data_akun_temp = {
					belanja: akun.belanja || 0,
					id_akun: akun.id_akun,
					is_bagi_hasil: akun.is_bagi_hasil || 0,
					is_bankeu_khusus: akun.is_bankeu_khusus || 0,
					is_bankeu_umum: akun.is_bankeu_umum || 0,
					is_barjas: akun.is_barjas || 0,
					is_bl: akun.is_bl || 0,
					is_bos: akun.is_bos || 0,
					is_btt: akun.is_btt || 0,
					is_bunga: akun.is_bunga || 0,
					is_gaji_asn: akun.is_gaji_asn || 0,
					is_hibah_brg: akun.is_hibah_brg || 0,
					is_hibah_uang: akun.is_hibah_uang || 0,
					is_locked: akun.is_locked || 0,
					is_modal_tanah: akun.is_modal_tanah || 0,
					is_pembiayaan: akun.is_pembiayaan || 0,
					is_pendapatan: akun.is_pendapatan || 0,
					is_sosial_brg: akun.is_sosial_brg || 0,
					is_sosial_uang: akun.is_sosial_uang || 0,
					is_subsidi: akun.is_subsidi || 0,
					ket_akun: akun.ket_akun || akun.keterangan || '',
					kode_akun: akun.kode_akun || '',
					kode_akun_lama: akun.kode_akun_lama || '',
					kode_akun_revisi: akun.kode_akun_revisi || '',
					kunci_tahun: akun.kunci_tahun || 0,
					level: akun.level || (akun.kode_akun ? String(akun.kode_akun).split('.').length : 1),
					mulai_tahun: akun.mulai_tahun || _token.tahun,
					nama_akun: akun.nama_akun || '',
					pembiayaan: akun.pembiayaan || 0,
					pendapatan: akun.pendapatan || 0,
					set_input: akun.set_input !== undefined ? akun.set_input : (akun.punya_anak === false ? 1 : 0),
					set_kab_kota: akun.set_kab_kota || 0,
					set_lokus: akun.set_lokus || 0,
					set_prov: akun.set_prov || 0,
					status: akun.status || ''
				};
				data_temp.push(data_akun_temp);
				if((i+1)%_length == 0){
					data_all.push(data_temp);
					data_temp = [];
				}
			});
			if(data_temp.length >= 1){
				data_all.push(data_temp);
			}

			var total_batch = data_all.length;
			data_all.reduce(function(sequence, currentBatch, idx){
				return sequence.then(function(){
					return new Promise(function(resolve_reduce){
						var nomor = idx + 1;
						var isLast = (nomor === total_batch);
						var payload = Object.assign({}, data_akun, {
							page: nomor,
							total_page: total_batch,
							akun: currentBatch
						});
						pesan_loading('Simpan batch ke ' + nomor + '/' + total_batch + ' data akun/rekening ke DB Lokal!');
						var msg = {
							message:{
								type: "get-url",
								content: {
									url: config.url_server_lokal,
									type: 'post',
									data: payload,
									return: isLast
								}
							}
						};
						chrome.runtime.sendMessage(msg, function(response) {
							console.log('responeMessage', response);
						});

						// dikasih jeda agar lebih aman di server
						setTimeout(function(){
							resolve_reduce();
						}, 800);
					})
					.catch(function(e){
						console.log(e);
						return Promise.resolve();
					});
				});
			}, Promise.resolve())
			.then(function(){
				// selesai kirim semua batch, menunggu respon dari background pada batch terakhir
			})
			.catch(function(e){
				console.log(e);
				hide_loading();
			});
		})
		.catch(function(e){
			console.log(e);
			hide_loading();
		});
	}
}