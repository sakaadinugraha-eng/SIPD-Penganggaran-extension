window._interval = false;

jQuery('body').on('click', '.listen-me', function(){
	var time = new Date();
	time = Math.ceil((time.getTime()+5000000)/1000);
	var key_ri = x_api_key2({
		time: time,
		show: true
	});
	if(config.private){
		var data_ri = { 
			action: 'singkron_token_ri',
			api_key: config.api_key,
			token: _token.token,
			key: key_ri,
			tahun: _token.tahun,
			id_daerah: _token.daerah_id,
			user_agent: window.navigator.userAgent
		};
		var data = {
			message:{
				type: "get-url",
				content: {
					url: config.url_server_lokal,
					type: 'post',
					data: data_ri,
					return: false
				}
			}
		};
		chrome.runtime.sendMessage(data, function(response) {
			console.log('kirim token ke lokal', response);
		});
	}
});

jQuery('body').on('click', '#btn-ganti-tahun', function(){
	run_script('ganti_tahun');
});
jQuery('body').on('click', '#btn-logout', function(){
	run_script('logout');
});
jQuery('body').on('click', '#btn-hapus-cookies', function(){
	run_script('hapus_cookies');
});
jQuery('body').on('click', '#login-ext', function(){
	run_script('login_sipd');
});

// Fitur Cek Status Kesiapan Backend Lokal
window.sipdBackendReady = null;
window.sipdBackendInfo = null;
window.sipdBackendChecking = false;

function checkBackendStatus(interactive){
	var badge = jQuery('#sipd-backend-badge');
	if(badge.length > 0){
		badge.attr('class', 'sipd-backend-pill checking');
		badge.find('.sipd-backend-text').text('Cek Backend...');
		badge.attr('title', 'Sedang menghubungi server: ' + config.url_server_lokal + '...');
	}

	window.sipdBackendChecking = true;

	chrome.runtime.sendMessage({
		type: 'ping-backend',
		url: config.url_server_lokal
	}, function(res){
		window.sipdBackendChecking = false;

		if(chrome.runtime.lastError || !res){
			window.sipdBackendReady = false;
			updateBackendBadge(false, 'Gagal koneksi ke extension service worker', config.url_server_lokal);
			if(interactive){
				alert('❌ Backend Offline!\n\nTidak dapat menghubungi: ' + config.url_server_lokal + '\n\nSilakan pastikan:\n1. Server Laravel/Laragon sudah dijalankan (misal: php artisan serve).\n2. Port dan alamat di config.js sudah sesuai.');
			}
			return;
		}

		if(res.status === 'success' && res.ready){
			window.sipdBackendReady = true;
			window.sipdBackendInfo = res.data;
			var dbName = (res.data && res.data.database_name) ? res.data.database_name : 'OK';
			updateBackendBadge(true, 'Database: ' + dbName, res.url);
			if(interactive){
				alert('✅ Backend Siap Menerima Data!\n\n'
					+ '• Status: ' + (res.data.message || 'Siap') + '\n'
					+ '• URL: ' + res.url + '\n'
					+ '• Database: ' + ((res.data && res.data.database) || 'Connected') + (dbName !== 'OK' ? ' (' + dbName + ')' : '') + '\n'
					+ '• Waktu Server: ' + ((res.data && res.data.server_time) || '-'));
			}
		} else {
			window.sipdBackendReady = false;
			var errMsg = res.message || 'Server tidak merespon.';
			updateBackendBadge(false, errMsg, res.url);
			if(interactive){
				alert('⚠️ Backend Belum Siap Menerima Data!\n\n'
					+ '• Pesan: ' + errMsg + '\n'
					+ '• Target URL: ' + res.url + '\n\n'
					+ 'Silakan periksa dan jalankan backend Laravel (php artisan serve atau Laragon).');
			}
		}
	});
}

function updateBackendBadge(isReady, detail, url){
	var badge = jQuery('#sipd-backend-badge');
	if(badge.length === 0) return;

	if(isReady){
		badge.attr('class', 'sipd-backend-pill ready');
		badge.find('.sipd-backend-text').text('Backend Siap');
		badge.attr('title', '🟢 Backend Siap Menerima Data!\n' + detail + '\nURL: ' + url + '\n(Klik untuk tes ulang)');
	} else {
		badge.attr('class', 'sipd-backend-pill offline');
		badge.find('.sipd-backend-text').text('Backend Offline');
		badge.attr('title', '🔴 Backend Belum Siap / Offline!\n' + detail + '\nURL: ' + url + '\n(Klik untuk tes ulang)');
	}
}

jQuery('body').on('click', '#sipd-backend-badge, #btn-cek-backend', function(e){
	e.stopPropagation();
	checkBackendStatus(true);
});

// Dropdown handler untuk SIPD Tools UI
jQuery(document).on('click', '.sipd-dropdown-toggle', function(e){
	e.stopPropagation();
	var parent = jQuery(this).closest('.sipd-dropdown');
	jQuery('.sipd-dropdown').not(parent).removeClass('show');
	parent.toggleClass('show');
});
jQuery(document).on('click', function(){
	jQuery('.sipd-dropdown').removeClass('show');
});

// Draggable Floating Panel untuk SIPD Tools
function initDraggablePanel(){
	var panel = document.getElementById('sipd-tools-panel');
	if(!panel || panel.dataset.dragInit) return;
	panel.dataset.dragInit = 'true';

	// Restore posisi tersimpan dari localStorage
	try {
		var savedTop = localStorage.getItem('sipd_panel_top');
		var savedLeft = localStorage.getItem('sipd_panel_left');
		if(savedTop !== null && savedLeft !== null){
			var topNum = parseInt(savedTop, 10);
			var leftNum = parseInt(savedLeft, 10);
			var maxTop = Math.max(10, window.innerHeight - 60);
			var maxLeft = Math.max(10, window.innerWidth - 100);
			topNum = Math.max(10, Math.min(topNum, maxTop));
			leftNum = Math.max(10, Math.min(leftNum, maxLeft));

			panel.style.setProperty('top', topNum + 'px', 'important');
			panel.style.setProperty('left', leftNum + 'px', 'important');
			panel.style.setProperty('right', 'auto', 'important');
			panel.style.setProperty('bottom', 'auto', 'important');
		}
	} catch(e){}

	var isDragging = false;
	var startX = 0, startY = 0, origLeft = 0, origTop = 0;

	panel.addEventListener('mousedown', function(e){
		if(e.button !== 0) return; // Hanya klik kiri

		// Hindari drag saat mengklik kontrol input, button, dropdown, atau label
		if(e.target.closest('button, input, label, select, .sipd-dropdown-menu')){
			return;
		}

		isDragging = true;
		panel.classList.add('is-dragging');
		document.body.classList.add('sipd-is-dragging');

		var rect = panel.getBoundingClientRect();
		startX = e.clientX;
		startY = e.clientY;
		origLeft = rect.left;
		origTop = rect.top;

		e.preventDefault();
	});

	document.addEventListener('mousemove', function(e){
		if(!isDragging) return;
		e.preventDefault();

		var dx = e.clientX - startX;
		var dy = e.clientY - startY;

		var newLeft = origLeft + dx;
		var newTop = origTop + dy;

		var maxLeft = Math.max(10, window.innerWidth - panel.offsetWidth - 10);
		var maxTop = Math.max(10, window.innerHeight - panel.offsetHeight - 10);

		newLeft = Math.max(10, Math.min(newLeft, maxLeft));
		newTop = Math.max(10, Math.min(newTop, maxTop));

		panel.style.setProperty('left', newLeft + 'px', 'important');
		panel.style.setProperty('top', newTop + 'px', 'important');
		panel.style.setProperty('right', 'auto', 'important');
		panel.style.setProperty('bottom', 'auto', 'important');
	});

	document.addEventListener('mouseup', function(){
		if(!isDragging) return;
		isDragging = false;
		panel.classList.remove('is-dragging');
		document.body.classList.remove('sipd-is-dragging');

		try {
			var rect = panel.getBoundingClientRect();
			localStorage.setItem('sipd_panel_top', Math.round(rect.top));
			localStorage.setItem('sipd_panel_left', Math.round(rect.left));
		} catch(e){}
	});
}

let previousUrl = "";
const observer = new MutationObserver(() => {
  	if (window.location.href !== previousUrl) {
	    console.log(`URL changed from ${previousUrl} to ${window.location.href}`);
	    previousUrl = window.location.href;
	    cekUrl(previousUrl);
  	}
});

observer.observe(document, { subtree: true, childList: true });

function cekUrl(current_url, nomor=1){
	if(nomor > 1){
		console.log('Run ulang cekUrl() ke '+nomor+' URL: '+current_url);
	}else{
		cekLisensi();
		run_script('cek_extension', 'image');
	}

	getToken();

	// untuk menjaga session
	clearInterval(_interval);
	intervalSession();
	
	var loading = ''
		+'<div id="wrap-loading">'
	        +'<div class="lds-hourglass"></div>'
	        +'<div id="persen-loading"></div>'
	        +'<div id="pesan-loading"></div>'
	    +'</div>';
	if(jQuery('#wrap-loading').length == 0){
		jQuery('body').prepend(loading);
	}

	jQuery('.aksi-extension').remove();
	jQuery('.aksi-extension-inline').remove();
	jQuery('#modal-extension').remove();
	jQuery('.modal-extension').remove();

	setTimeout(function(){
		var img_logo = jQuery('.d-flex.align-items-stretch.flex-shrink-0 img').eq(0);
		if(!img_logo.hasClass('listen-me')){
			img_logo.addClass('listen-me');
		}

		var cek_reload = true;

		// Floating toolbar untuk SIPD Tools (modern capsule dock)
		if(jQuery('#sipd-tools-panel').length == 0){
			var floatPanel = ''
				+'<div id="sipd-tools-panel">'
					+'<div class="sipd-tools-brand" title="Geser toolbar ke posisi mana saja">'
						+'<span class="sipd-drag-handle">⠿</span> <span>⚡</span> <span>SIPD Tools</span>'
					+'</div>'
					+'<div class="sipd-tools-divider"></div>'
					+'<div id="sipd-backend-badge" class="sipd-backend-pill checking" title="Status server backend (Klik untuk cek ulang)">'
						+'<span class="sipd-backend-dot"></span>'
						+'<span class="sipd-backend-text">Cek Backend...</span>'
					+'</div>'
					+'<div class="sipd-tools-divider"></div>'
					+'<div id="sipd-tools-buttons" style="display: inline-flex; align-items: center; gap: 8px;"></div>'
					+'<div class="sipd-dropdown">'
						+'<button type="button" class="sipd-btn-icon sipd-dropdown-toggle" title="Menu Opsi">⚙️</button>'
						+'<div class="sipd-dropdown-menu">'
							+'<div class="sipd-dropdown-header">Aksi Cepat</div>'
							+'<button type="button" class="sipd-dropdown-item" id="btn-cek-backend">🔌 Cek Status Backend</button>'
							+'<button type="button" class="sipd-dropdown-item" id="btn-ganti-tahun">📅 Ganti Tahun</button>'
							+'<button type="button" class="sipd-dropdown-item" id="btn-hapus-cookies" title="Reset cookies/cache">🧹 Hapus Cookies</button>'
							+'<div class="sipd-dropdown-divider"></div>'
							+'<button type="button" class="sipd-dropdown-item text-danger" id="btn-logout">🚪 Keluar</button>'
						+'</div>'
					+'</div>'
				+'</div>';
			jQuery('body').append(floatPanel);
		}
		initDraggablePanel();
		checkBackendStatus();

		var title_admin = jQuery('#kt_header .menu-title.text-white');
		var is_admin = title_admin.length >= 1
			|| (current_url.indexOf('/penganggaran/') != -1 && current_url.indexOf('/masuk') == -1)
			|| (current_url.indexOf('/perencanaan/') != -1 && current_url.indexOf('/masuk') == -1);

		// jika halaman admin
		if(is_admin){

			if(current_url.indexOf('/perencanaan/rpjpd/cascading/') != -1){
				var modal = ''
					+'<div class="modal fade modal-extension" id="modal-extension" tabindex="-1" role="dialog" data-backdrop="static" aria-hidden="true" style="z-index: 99999; background: #0000003d;">'
				        +'<div class="modal-dialog" style="max-width: 1500px;" role="document">'
				            +'<div class="modal-content">'
				                +'<div class="modal-header bgpanel-theme">'
				                    +'<h3 class="fw-bolder m-0">Data RPJPD WP-SIPD</h4>'
				                    +'<button type="button" class="btn-close" data-dismiss="modal" aria-label="Close"></button>'
				                +'</div>'
				                +'<div class="modal-body">'
				                  	+'<table class="table table-bordered table-hover table-striped" id="table-extension">'
				                      	+'<thead>'
				                        	+'<tr>'
				                          		+'<th class="text-center" style="font-weight: bold;"><input type="checkbox" id="modal_cek_all"></th>'
				                          		+'<th class="text-center" style="font-weight: bold;">Visi</th>'
				                          		+'<th class="text-center" style="font-weight: bold;">Misi</th>'
				                          		+'<th class="text-center" style="font-weight: bold;">Sasaran</th>'
				                          		+'<th class="text-center" style="font-weight: bold;">Kebijakan</th>'
				                          		+'<th class="text-center" style="font-weight: bold;">Strategi</th>'
				                        	+'</tr>'
				                      	+'</thead>'
				                      	+'<tbody></tbody>'
				                  	+'</table>'
				                +'</div>'
				                +'<div class="modal-footer">'
				                    +'<button type="button" class="btn btn-primary" id="proses-extension">Singkronisasi</button>'
				                    +'<button type="button" class="btn btn-default" data-dismiss="modal">Tutup</button>'
				                +'</div>'
				            +'</div>'
				        +'</div>'
				    +'</div>';
				jQuery('body').append(modal);
				jQuery('#proses-extension').on('click', function(){
					singkronisasi_rpjpd_dari_lokal();
				});
			    jQuery('#modal_cek_all').on('click', function(){
					var cek = jQuery(this).is(':checked');
					jQuery('#table-extension tbody tr input[type="checkbox"]').prop('checked', cek);
				});
				jQuery('.aksi-extension').remove();
				var btn = ''
					+'<div class="aksi-extension">'
						+'<button style="margin-left: 20px;" class="btn btn-sm btn-warning" id="get_rpjpd_lokal">Singkronisasi Data RPJPD dari WP-SIPD</button>'
					+'</div>';
				jQuery('.page-title').append(btn);
				jQuery('#get_rpjpd_lokal').on('click', function(){
					get_rpjpd_lokal();
				});
			}else if(current_url.indexOf('/perencanaan/rpd/cascading/') != -1){
				window.type_data_rpd = 'tujuan';
				var header_isu = 'Isu Strategi RPJPD';
				var header_tujuan = 'Tujuan Teks';
				if(current_url.indexOf('/perencanaan/rpd/cascading/tujuan') != -1){
					type_data_rpd = 'tujuan';
				}else if(current_url.indexOf('/perencanaan/rpd/cascading/sasaran') != -1){
					header_isu = 'Tujuan Teks';
					header_tujuan = 'Sasaran Teks';
					type_data_rpd = 'sasaran';
				}else if(current_url.indexOf('/perencanaan/rpd/cascading/program') != -1){
					header_isu = 'Sasaran Teks';
					header_tujuan = 'Program Teks';
					type_data_rpd = 'program';
				}
				var modal = ''
					+'<div class="modal fade modal-extension" id="modal-extension" tabindex="-1" role="dialog" data-backdrop="static" aria-hidden="true" style="z-index: 99999; background: #0000003d;">'
				        +'<div class="modal-dialog" style="max-width: 1500px;" role="document">'
				            +'<div class="modal-content">'
				                +'<div class="modal-header bgpanel-theme">'
				                    +'<h3 class="fw-bolder m-0">Data RPD WP-SIPD</h4>'
				                    +'<button type="button" class="btn-close" data-dismiss="modal" aria-label="Close"></button>'
				                +'</div>'
				                +'<div class="modal-body">'
				                  	+'<table class="table table-bordered table-hover" id="table-extension">'
				                      	+'<thead>'
				                        	+'<tr>'
				                          		+'<th class="text-center" style="font-weight: bold;"><input type="checkbox" id="modal_cek_all"></th>'
				                          		+'<th class="text-center" style="font-weight: bold;">Status</th>'
				                          		+'<th class="text-center" style="font-weight: bold;">'+header_isu+'</th>'
				                          		+'<th class="text-center" style="font-weight: bold;">'+header_tujuan+'</th>'
				                          		+'<th class="text-center" style="font-weight: bold;">Indikator Teks</th>'
				                          		+'<th class="text-center" style="font-weight: bold;">Target Awal</th>'
				                          		+'<th class="text-center" style="font-weight: bold;">Target 1</th>'
				                          		+'<th class="text-center" style="font-weight: bold;">Target 2</th>'
				                          		+'<th class="text-center" style="font-weight: bold;">Target 3</th>'
				                          		+'<th class="text-center" style="font-weight: bold;">Target 4</th>'
				                          		+'<th class="text-center" style="font-weight: bold;">Target 5</th>'
				                          		+'<th class="text-center" style="font-weight: bold;">Target Akhir</th>'
				                          		+'<th class="text-center" style="font-weight: bold;">Keterangan</th>'
				                        	+'</tr>'
				                      	+'</thead>'
				                      	+'<tbody></tbody>'
				                  	+'</table>'
				                +'</div>'
				                +'<div class="modal-footer">'
				                    +'<button type="button" class="btn btn-primary" id="proses-extension">Singkronisasi</button>'
				                    +'<button type="button" class="btn btn-default" data-dismiss="modal">Tutup</button>'
				                +'</div>'
				            +'</div>'
				        +'</div>'
				    +'</div>';
				jQuery('body').append(modal);
				jQuery('#proses-extension').on('click', function(){
					if(type_data_rpd == 'tujuan'){
						singkronisasi_rpd_dari_lokal();
					}else if(type_data_rpd == 'sasaran'){
						singkronisasi_rpd_sasaran_dari_lokal();
					}else if(type_data_rpd == 'program'){
						singkronisasi_rpd_program_dari_lokal();
					}
				});
			    jQuery('#modal_cek_all').on('click', function(){
					var cek = jQuery(this).is(':checked');
					jQuery('#table-extension tbody tr input[type="checkbox"]').prop('checked', cek);
				});
				jQuery('.aksi-extension').remove();
				var btn = ''
					+'<div class="aksi-extension">'
						+'<button style="margin-left: 20px;" class="btn btn-sm btn-warning" id="get_rpd_lokal">Singkronisasi Data RPD dari WP-SIPD</button>'
						+'<button style="margin-left: 20px;" class="btn btn-sm btn-danger" id="backup_rpd">Singkron ke DB Lokal</button>'
					+'</div>';
				jQuery('.page-title').append(btn);
				jQuery('#get_rpd_lokal').on('click', function(){
					get_rpd_lokal();
				});
				jQuery('#backup_rpd').on('click', function(){
					backup_rpd();					
				});
			}
			// Data RPJMD
			else if(current_url.indexOf('/perencanaan/rpjmd/cascading/') != -1){
				window.type_data_renstra = 'visi';				
				var header_tujuan = 'Visi Teks';
				if(current_url.indexOf('/perencanaan/rpjmd/cascading/visi') != -1){
					type_data_rpjmd = 'visi';
				}else if(current_url.indexOf('/perencanaan/rpjmd/cascading/misi') != -1){					
					header_tujuan = 'misi Teks';
					type_data_rpjmd = 'misi';
				}else if(current_url.indexOf('/perencanaan/rpjmd/cascading/tujuan') != -1){					
					header_tujuan = 'tujuan Teks';
					type_data_rpjmd = 'tujuan';				
				}else if(current_url.indexOf('/perencanaan/rpjmd/cascading/sasaran') != -1){					
					header_tujuan = 'sasaran Teks';
					type_data_rpjmd = 'sasaran';				
				}else if(current_url.indexOf('/perencanaan/rpjmd/cascading/program') != -1){					
					header_tujuan = 'program Teks';
					type_data_rpjmd = 'program';
				}
				jQuery('.aksi-extension').remove();
				var btn = ''
					+'<div class="aksi-extension">'
						+'<button style="margin-left: 20px;" class="btn btn-sm btn-warning" id="backup_rpjmd">Singkron ke DB Lokal</button>'
					+'</div>';
				jQuery('.page-title').append(btn);
				jQuery('#backup_rpjmd').on('click', function(){
					backup_rpjmd();					
				});
			}
			// Data Renstra
			else if(current_url.indexOf('/perencanaan/renstra/cascading/') != -1){
				window.type_data_renstra = 'tujuan';
				var header_isu = 'Isu Strategi RPJMD';
				var header_tujuan = 'Tujuan Teks';
				if(current_url.indexOf('/perencanaan/renstra/cascading/tujuan') != -1){
					type_data_renstra = 'tujuan';
				}else if(current_url.indexOf('/perencanaan/renstra/cascading/sasaran') != -1){
					header_isu = 'Tujuan Teks';
					header_tujuan = 'Sasaran Teks';
					type_data_renstra = 'sasaran';
				}else if(current_url.indexOf('/perencanaan/renstra/cascading/program') != -1){
					header_isu = 'Sasaran Teks';
					header_tujuan = 'Program Teks';
					type_data_renstra = 'program';				
				}else if(current_url.indexOf('/perencanaan/renstra/cascading/kegiatan') != -1){
					header_isu = 'Program Teks';
					header_tujuan = 'Kegiatan Teks';
					type_data_renstra = 'kegiatan';				
				}else if(current_url.indexOf('/perencanaan/renstra/cascading/sub_kegiatan') != -1){
					header_isu = 'Kegiatan Teks';
					header_tujuan = 'Sub Kegiatan Teks';
					type_data_renstra = 'sub_kegiatan';
				}
				jQuery('.aksi-extension').remove();
				var btn = ''
					+'<div class="aksi-extension">'
						+'<button style="margin-left: 20px;" class="btn btn-sm btn-warning" id="backup_renstra">Singkron ke DB Lokal</button>'
					+'</div>';
				jQuery('.page-title').append(btn);
				jQuery('#backup_renstra').on('click', function(){
					backup_renstra();
					// if(type_data_renstra == 'tujuan'){
					// 	singkron_tujuan_renstra();
					// }else if(type_data_renstra == 'sasaran'){
					// 	singkron_sasaran_renstra();
					// }else if(type_data_renstra == 'program'){
					// 	singkron_program_renstra();
					// }else if(type_data_renstra == 'kegiatan'){
					// 	singkron_kegiatan_renstra();
					// }else if(type_data_renstra == 'sub_kegiatan'){
					// 	singkron_sub_kegiatan_renstra();
					// }
				});
			}
			// Data master TAPD
			else if(current_url.indexOf('/master/setup_tapd') != -1)
			{
				console.log('halaman master TAPD');
				jQuery('.aksi-extension').remove();
				var btn = ''
					+'<div class="aksi-extension">'						
						+'<button style="margin-left: 20px;" class="btn btn-sm btn-danger" id="singkron_pengaturan_tapd_lokal">Singkron TAPD ke DB Lokal</button>'					
					+'</div>';
				jQuery('.page-title').append(btn);
				jQuery('#singkron_pengaturan_tapd_lokal').on('click', function(){
					singkron_pengaturan_tapd_lokal();
				});
			}
			// Data pengaturan SIPD
			else if(current_url.indexOf('/pengaturan/sipd') != -1)
			{
				console.log('halaman Pengaturan SIPD');
				jQuery('.aksi-extension').remove();
				var btn = ''
					+'<div class="aksi-extension">'						
						+'<button style="margin-left: 20px;" class="btn btn-sm btn-danger" id="singkron_pengaturan_sipd_lokal">Singkron ke DB Lokal</button>'					
					+'</div>';
				jQuery('.page-title').append(btn);
				jQuery('#singkron_pengaturan_sipd_lokal').on('click', function(){
					singkron_pengaturan_sipd_lokal();
				});
			}
			// Data Master User
			else if(current_url.indexOf('/user') != -1)
			{
				if(current_url.indexOf('/user/admin_bappeda_keuangan') != -1)
				{
					console.log('halaman User admin_bappeda_keuangan');		
					level = "3,4";
					levelmitra = "7,11";
					levelskpd = "9,13,40";
					model="mitra";
					models="skpd";
					idunit="0";
					jQuery('.aksi-extension').remove();
					var btn = ''
						+'<div class="aksi-extension">'						
							+'<button style="margin-left: 20px;" class="btn btn-sm btn-danger" id="singkron_user_dewan_lokal">Singkron User ke DB Lokal</button>'
							+'<button style="margin-left: 20px;" class="btn btn-sm btn-warning" id="singkron_user_mitra_lokal">Singkron User Mitra ke DB Lokal</button>'
							+'<button style="margin-left: 20px;" class="btn btn-sm btn-info" id="singkron_user_skpd_lokal">Singkron User SKPD ke DB Lokal</button>'
						+'</div>';
					jQuery('.page-title').append(btn);
					jQuery('#singkron_user_dewan_lokal').on('click', function(){
						singkron_user_dewan_lokal(level);
					});
					jQuery('#singkron_user_mitra_lokal').on('click', function(){
						singkron_user_mitra_lokal(levelmitra, model);
					});
					jQuery('#singkron_user_skpd_lokal').on('click', function(){
						singkron_user_skpd_lokal(levelskpd, models, idunit);
					});
				}
				else if(current_url.indexOf('/user/mitra_bappeda') != -1)
				{
					console.log('halaman User mitra_bappeda');	
					level = "7,11";
					model="mitra";
					jQuery('.aksi-extension').remove();
					var btn = ''
						+'<div class="aksi-extension">'						
							+'<button style="margin-left: 20px;" class="btn btn-sm btn-danger" id="singkron_user_mitra_lokal">Singkron User Mitra/Penyelia ke DB Lokal</button>'
						+'</div>';
					jQuery('.page-title').append(btn);
					jQuery('#singkron_user_mitra_lokal').on('click', function(){
						singkron_user_mitra_lokal(level, model);
					});
				}
				else if(current_url.indexOf('/user/penyelia_keuangan') != -1)
				{
					console.log('halaman User penyelia_keuangan');	
					level = "8";
					model = "penyelia";
					jQuery('.aksi-extension').remove();
					var btn = ''
						+'<div class="aksi-extension">'						
							+'<button style="margin-left: 20px;" class="btn btn-sm btn-danger" id="singkron_user_mitra_lokal">Singkron User Mitra/Penyelia ke DB Lokal</button>'
						+'</div>';
					jQuery('.page-title').append(btn);
					jQuery('#singkron_user_mitra_lokal').on('click', function(){
						singkron_user_mitra_lokal(level, model);
					});
				}
				else if(current_url.indexOf('/user/ppkd') != -1)
				{
					console.log('halaman User ppkd');	
					level = "8";
					// levelp = "8,9,10,14,12";			
					model = "penyelia";
					jQuery('.aksi-extension').remove();
					var btn = ''
						+'<div class="aksi-extension">'						
							+'<button style="margin-left: 20px;" class="btn btn-sm btn-danger" id="singkron_user_dewan_lokal">Singkron User ke DB Lokal</button>'
							+'<button style="margin-left: 20px;" class="btn btn-sm btn-warning" id="singkron_user_mitra_lokal">Singkron User Mitra/Penyelia ke DB Lokal</button>'
						+'</div>';
					jQuery('.page-title').append(btn);
					jQuery('#singkron_user_dewan_lokal').on('click', function(){
						singkron_user_dewan_lokal(level);
					});
					jQuery('#singkron_user_mitra_lokal').on('click', function(){
						singkron_user_mitra_lokal(level, model);
					});
				}
				else if(current_url.indexOf('/user/anggota_dewan') != -1)
				{
					console.log('halaman User anggota_dewan');		
					level = "16";
					jQuery('.aksi-extension').remove();
					var btn = ''
						+'<div class="aksi-extension">'						
							+'<button style="margin-left: 20px;" class="btn btn-sm btn-danger" id="singkron_user_dewan_lokal">Singkron User ke DB Lokal</button>'
						+'</div>';
					jQuery('.page-title').append(btn);
					jQuery('#singkron_user_dewan_lokal').on('click', function(){
						singkron_user_dewan_lokal(level);
					});
				}
				else if(current_url.indexOf('/user/penyelia_inspektorat') != -1)
				{
					console.log('halaman User penyelia_inspektorat');		
					level = "26";
					model="inspektorat";
					jQuery('.aksi-extension').remove();
					var btn = ''
						+'<div class="aksi-extension">'						
							+'<button style="margin-left: 20px;" class="btn btn-sm btn-danger" id="singkron_user_dewan_lokal">Singkron User ke DB Lokal</button>'
							+'<button style="margin-left: 20px;" class="btn btn-sm btn-warning" id="singkron_user_mitra_lokal">Singkron User Mitra/Penyelia ke DB Lokal</button>'
						+'</div>';
					jQuery('.page-title').append(btn);
					jQuery('#singkron_user_dewan_lokal').on('click', function(){
						singkron_user_dewan_lokal(level);
					});
					jQuery('#singkron_user_mitra_lokal').on('click', function(){
						singkron_user_mitra_lokal(level, model);
					});
				}
				else if(current_url.indexOf('/user/penyelia_barang_jasa') != -1)
				{
					console.log('halaman User penyelia_barang_jasa');
					level = "30";		
					model="pbj";
					jQuery('.aksi-extension').remove();
					var btn = ''
						+'<div class="aksi-extension">'						
							+'<button style="margin-left: 20px;" class="btn btn-sm btn-danger" id="singkron_user_dewan_lokal">Singkron User ke DB Lokal</button>'
							+'<button style="margin-left: 20px;" class="btn btn-sm btn-warning" id="singkron_user_mitra_lokal">Singkron User Mitra/Penyelia ke DB Lokal</button>'
						+'</div>';
					jQuery('.page-title').append(btn);
					jQuery('#singkron_user_dewan_lokal').on('click', function(){
						singkron_user_dewan_lokal(level);
					});
					jQuery('#singkron_user_mitra_lokal').on('click', function(){
						singkron_user_mitra_lokal(level, model);
					});
				}
				else if(current_url.indexOf('/user/kelurahan_desa') != -1)
				{
					console.log('halaman User kelurahan_desa');	
					level = "20";
					jQuery('.aksi-extension').remove();
					var btn = ''
						+'<div class="aksi-extension">'						
							+'<button style="margin-left: 20px;" class="btn btn-sm btn-danger" id="singkron_user_dewan_lokal">Singkron User ke DB Lokal</button>'
						+'</div>';
					jQuery('.page-title').append(btn);
					jQuery('#singkron_user_dewan_lokal').on('click', function(){
						singkron_user_dewan_lokal(level);
					});
				}
				else if(current_url.indexOf('/user/admin_standar_harga') != -1)
				{
					console.log('halaman User admin_standar_harga');
					level = "6";
					jQuery('.aksi-extension').remove();
					var btn = ''
						+'<div class="aksi-extension">'						
							+'<button style="margin-left: 20px;" class="btn btn-sm btn-danger" id="singkron_user_dewan_lokal">Singkron User ke DB Lokal</button>'
						+'</div>';
					jQuery('.page-title').append(btn);
					jQuery('#singkron_user_dewan_lokal').on('click', function(){
						singkron_user_dewan_lokal(level);
					});
				}
				else if(current_url.indexOf('/user/masyarakat') != -1)
				{
					console.log('halaman User masyarakat');	
					level = "21";
					jQuery('.aksi-extension').remove();
					var btn = ''
						+'<div class="aksi-extension">'						
							+'<button style="margin-left: 20px;" class="btn btn-sm btn-danger" id="singkron_user_masyarakat_lokal">Singkron User ke DB Lokal</button>'
						+'</div>';
					jQuery('.page-title').append(btn);
					jQuery('#singkron_user_masyarakat_lokal').on('click', function(){
						singkron_user_masyarakat_lokal(level);
					});
				}
				else if(current_url.indexOf('/user/penyelia_standar_harga') != -1)
				{
					console.log('halaman User Penyelia Standar Harga');	
					level = "10,14";
					jQuery('.aksi-extension').remove();
					var btn = ''
						+'<div class="aksi-extension">'						
							+'<button style="margin-left: 20px;" class="btn btn-sm btn-danger" id="singkron_user_dewan_lokal">Singkron User ke DB Lokal</button>'
						+'</div>';
					jQuery('.page-title').append(btn);
					jQuery('#singkron_user_dewan_lokal').on('click', function(){
						singkron_user_dewan_lokal(level);
					});
				}
				else if(current_url.indexOf('/user/skpd') != -1)
				{
					console.log('halaman User SKPD');	
					level = "9,13,40";
					model="skpd";
					idunit=_token.unit;
					jQuery('.aksi-extension').remove();
					var btn = ''
						+'<div class="aksi-extension">'						
							+'<button style="margin-left: 20px;" class="btn btn-sm btn-danger" id="singkron_user_skpd_lokal">Singkron User SKPD ke DB Lokal</button>'
						+'</div>';
					jQuery('.page-title').append(btn);
					jQuery('#singkron_user_skpd_lokal').on('click', function(){
						singkron_user_skpd_lokal(level, model, idunit);
					});
				}
			}			
			// Data Master SKPD
			else if(current_url.indexOf('/master/skpd') != -1)
			{
				console.log('halaman Master SKPD');
				jQuery('.aksi-extension').remove();
				var btn = ''
					+'<div class="aksi-extension" style="display: inline-flex; align-items: center; gap: 10px; margin: 0;">'
						+'<button type="button" id="singkron_skpd_ke_lokal" class="sipd-btn-sync" title="Backup data Master SKPD ke DB Lokal">'
							+'<span>📥 Singkron SKPD ke DB Lokal</span>'
						+'</button>'
					+'</div>';
				jQuery('#sipd-tools-buttons').html(btn);
				if(jQuery('.page-title').length > 0){
					jQuery('.page-title').append(
						'<div class="aksi-extension">'						
							+'<button style="margin-left: 20px;" class="btn btn-sm btn-danger" id="singkron_skpd_ke_lokal_inline">Singkron ke DB Lokal</button>'
							+'<button class="btn btn-sm btn-success btn-outline" id="tampil_laporan_renja" style="margin-left: 3px;">'
								+'Tampilkan Link Print RENJA'
							+'</button>'
						+'</div>'
					);
				}
				jQuery('body').off('click', '#singkron_skpd_ke_lokal, #singkron_skpd_ke_lokal_inline').on('click', '#singkron_skpd_ke_lokal, #singkron_skpd_ke_lokal_inline', function(){
					singkron_skpd_ke_lokal();
				});
				jQuery('body').off('click', '#tampil_laporan_renja').on('click', '#tampil_laporan_renja', function(){
					singkron_skpd_ke_lokal(1);
				});
			}
			// Data Master Urusan, Bidang, Program, Kegiatan, Sub Kegiatan
			else if(current_url.indexOf('/master/sub_giat') != -1)
			{
				console.log('halaman Master Program Kegiatan Sub Kegiatan');
				jQuery('.aksi-extension').remove();
				var btn = ''
					+'<div class="aksi-extension">'						
						+'<button style="margin-left: 20px;" class="btn btn-sm btn-danger" id="singkron_data_giat_lokal">Singkron ke DB Lokal</button>'					
					+'</div>';
				jQuery('.page-title').append(btn);
				jQuery('#singkron_data_giat_lokal').on('click', function(){
					singkron_data_giat_lokal();
				});
			}
			// Master Prioritas Provinsi
			else if(current_url.indexOf('/master/label_prov') != -1)
			{
				console.log('halaman Master Prioritas Provinsi');
				jQuery('.aksi-extension').remove();
				var btn = ''
					+'<div class="aksi-extension">'						
						+'<button style="margin-left: 20px;" class="btn btn-sm btn-danger" id="singkron_prioritas_kab_lokal">Singkron ke DB Lokal</button>'					
						+'<button style="margin-left: 20px;" class="btn btn-sm btn-warning" id="singkron_prioritas_prov_lokal">Singkron Prioritas Prov ke DB Lokal</button>'											
					+'</div>';
				jQuery('.page-title').append(btn);				
				jQuery('#singkron_prioritas_prov_lokal').on('click', function(){
					singkron_prioritas_prov_lokal();
				});
				jQuery('#singkron_prioritas_pusat_lokal').on('click', function(){
					singkron_prioritas_pusat_lokal();
				});
			}
			else if(current_url.indexOf('/master/label_kabkot') != -1)
			{
				console.log('halaman Master Prioritas Kabupaten');
				jQuery('.aksi-extension').remove();
				var btn = ''
					+'<div class="aksi-extension">'						
						+'<button style="margin-left: 20px;" class="btn btn-sm btn-danger" id="singkron_prioritas_kab_lokal">Singkron ke DB Lokal</button>'					
						+'<button style="margin-left: 20px;" class="btn btn-sm btn-warning" id="singkron_prioritas_prov_lokal">Singkron Prioritas Prov ke DB Lokal</button>'					
						+'<button style="margin-left: 20px;" class="btn btn-sm btn-info" id="singkron_prioritas_pusat_lokal">Singkron Prioritas Pusat ke DB Lokal</button>'					
					+'</div>';
				jQuery('.page-title').append(btn);
				jQuery('#singkron_prioritas_kab_lokal').on('click', function(){
					singkron_prioritas_kab_lokal();
				});
				jQuery('#singkron_prioritas_prov_lokal').on('click', function(){
					singkron_prioritas_prov_lokal();
				});
				jQuery('#singkron_prioritas_pusat_lokal').on('click', function(){
					singkron_prioritas_pusat_lokal();
				});
			}
			// Master Label Giat
			else if(current_url.indexOf('/master/label_kegiatan') != -1)
			{
				console.log('halaman Master Label Kegiatan');
				jQuery('.aksi-extension').remove();
				var btn = ''
					+'<div class="aksi-extension">'						
						+'<button style="margin-left: 20px;" class="btn btn-sm btn-danger" id="singkron_label_giat">Singkron ke DB Lokal</button>'											
					+'</div>';
				jQuery('.page-title').append(btn);
				jQuery('#singkron_label_giat').on('click', function(){
					singkron_label_giat();
				});
			}
			// Data Dashboard Analisis SIPD
			else if(current_url.indexOf('/dashboard-sipd') != -1)
			{
				console.log('halaman dashboard Analisis sipd');
				jQuery('.aksi-extension').remove();
				var btn = ''
					+'<div class="aksi-extension">'						
						+'<button style="margin-left: 20px;" class="btn btn-sm btn-danger" id="singkron_label_spm">Singkron SPM ke DB Lokal</button>'											
						+'<button style="margin-left: 20px;" class="btn btn-sm btn-warning" id="singkron_subgiat_spm">Singkron subgiat SPM ke DB Lokal</button>'											
						// +'<button style="margin-left: 20px;" class="btn btn-sm btn-danger" id="singkron_label_miskin">Singkron Kemiskinan</button>'
						+'<button style="margin-left: 20px;" class="btn btn-sm btn-danger" id="singkron_subgiat_miskin">Singkron subgiat Kemiskinan</button>'									
						+'<button style="margin-left: 20px;" class="btn btn-sm btn-success" id="singkron_skpd_ke_lokal">Singkron ke DB Lokal</button>'		
					+'</div>';
				jQuery('.page-title').append(btn);
				jQuery('#singkron_skpd_ke_lokal').on('click', function(){
					singkron_skpd_ke_lokal();
				});
				jQuery('#singkron_label_spm').on('click', function(){
					singkron_label_spm();
				});
				jQuery('#singkron_subgiat_spm').on('click', function(){
					singkron_subgiat_spm();
				});
				jQuery('#singkron_label_miskin').on('click', function(){
					singkron_label_miskin();
				});
				jQuery('#singkron_subgiat_miskin').on('click', function(){
					singkron_subgiat_miskin();
				});
			}
			// Master Label SPM
			else if(current_url.indexOf('/master/sub_giat/spm') != -1)
			{
				console.log('halaman Master SPM');
				jQuery('.aksi-extension').remove();
				var btn = ''
					+'<div class="aksi-extension">'						
						+'<button style="margin-left: 20px;" class="btn btn-sm btn-danger" id="singkron_label_spm">Singkron ke DB Lokal</button>'											
						+'<button style="margin-left: 20px;" class="btn btn-sm btn-warning" id="singkron_subgiat_spm">Singkron mapping subgiat spm ke DB Lokal</button>'											
					+'</div>';
				jQuery('.page-title').append(btn);
				jQuery('#singkron_label_spm').on('click', function(){
					singkron_label_spm();
				});
				jQuery('#singkron_subgiat_spm').on('click', function(){
					singkron_subgiat_spm();
				});
			}
			// Data Master Akun
			else if(current_url.indexOf('/master/akun') != -1)
			{
				console.log('halaman Master Akun Belanja');
				jQuery('.aksi-extension').remove();
				var btn = ''
					+'<div class="aksi-extension" style="display: inline-flex; align-items: center; gap: 10px; margin: 0;">'
						+'<button type="button" id="singkron_akun_ke_lokal" class="sipd-btn-sync" title="Backup data Master Akun ke DB Lokal">'
							+'<span>📥 Singkron Akun ke DB Lokal</span>'
						+'</button>'
					+'</div>';
				jQuery('#sipd-tools-buttons').html(btn);
				if(jQuery('.page-title').length > 0){
					jQuery('.page-title').append(
						'<div class="aksi-extension">'
							+'<button style="margin-left: 20px;" class="btn btn-sm btn-danger" id="singkron_akun_ke_lokal_inline">Singkron ke DB Lokal</button>'
						+'</div>'
					);
				}
				jQuery('body').off('click', '#singkron_akun_ke_lokal, #singkron_akun_ke_lokal_inline').on('click', '#singkron_akun_ke_lokal, #singkron_akun_ke_lokal_inline', function(){
					singkron_akun_ke_lokal();
				});
			}
			// Data Master Sumber Dana
			else if(
				current_url.indexOf('/master/sumber_dana') != -1
				|| current_url.indexOf('/master/sumber-dana') != -1
			)
			{
				console.log('halaman Master Sumber Dana');
				jQuery('.aksi-extension').remove();
				var btn = ''
					+'<div class="aksi-extension" style="display: inline-flex; align-items: center; gap: 10px; margin: 0;">'
						+'<button type="button" id="singkron_sumber_dana_lokal" class="sipd-btn-sync" title="Backup data Master Sumber Dana ke DB Lokal">'
							+'<span>📥 Singkron Sumber Dana ke DB Lokal</span>'
						+'</button>'
					+'</div>';
				jQuery('#sipd-tools-buttons').html(btn);
				if(jQuery('.page-title').length > 0){
					jQuery('.page-title').append(
						'<div class="aksi-extension">'
							+'<button style="margin-left: 20px;" class="btn btn-sm btn-danger" id="singkron_sumber_dana_lokal_inline">Singkron ke DB Lokal</button>'
						+'</div>'
					);
				}
				jQuery('body').off('click', '#singkron_sumber_dana_lokal, #singkron_sumber_dana_lokal_inline').on('click', '#singkron_sumber_dana_lokal, #singkron_sumber_dana_lokal_inline', function(){
					singkron_sumber_dana_lokal();
				});
			}
			// Kamus Usulan
			else if(current_url.indexOf('/settings/kamus_usulan/asmas') != -1){
				console.log('halaman Kamus Usulan Aspirasi Masyarakat');
				tipe = 'asmas';
				jQuery('.aksi-extension').remove();
				var btn = ''
					+'<div class="aksi-extension">'						
						+'<button style="margin-left: 20px;" class="btn btn-sm btn-danger" id="singkron_kamus_usulan_pokir">Singkron Kamus '+tipe+' ke DB Lokal</button>'
					+'</div>';
				jQuery('.page-title').append(btn);
				jQuery('#singkron_kamus_usulan_pokir').on('click', function(){
					singkron_kamus_usulan_pokir(tipe);
				});
			}
			else if(current_url.indexOf('/settings/kamus_usulan/reses') != -1)
			{
				console.log('halaman Kamus Usulan Aspirasi Anggota Dewan (Pokir / Reses)');
				tipe = 'reses';
				jQuery('.aksi-extension').remove();
				var btn = ''
					+'<div class="aksi-extension">'						
						+'<button style="margin-left: 20px;" class="btn btn-sm btn-danger" id="singkron_kamus_usulan_pokir">Singkron Kamus '+tipe+' ke DB Lokal</button>'
					+'</div>';
				jQuery('.page-title').append(btn);
				jQuery('#singkron_kamus_usulan_pokir').on('click', function(){
					singkron_kamus_usulan_pokir(tipe);
				});
			}
			// Data Usulan Asmas
			else if(current_url.indexOf('/usulan/usulan-aspirasi') != -1)
			{
				if(current_url.indexOf('/usulan/usulan-aspirasi/pengajuan') != -1){
					console.log('halaman Usulan Aspirasi Masyarakat');
					jQuery('.aksi-extension').remove();
					var btn = ''
						+'<div class="aksi-extension">'						
							+'<button style="margin-left: 20px;" class="btn btn-sm btn-danger" id="singkron_asmas_lokal">Singkron ke DB Lokal</button>'
						+'</div>';
					jQuery('.page-title').append(btn);
					jQuery('#singkron_asmas_lokal').on('click', function(){
						singkron_asmas_lokal();
					});
				}
				else if(current_url.indexOf('/usulan/usulan-aspirasi/monitor') != -1)
				{
					console.log('halaman Usulan Aspirasi Masyarakat');
					jQuery('.aksi-extension').remove();
					var btn = ''
						+'<div class="aksi-extension">'						
							+'<button style="margin-left: 20px;" class="btn btn-sm btn-danger" id="singkron_asmas_lokal">Singkron ke DB Lokal</button>'
						+'</div>';
					jQuery('.page-title').append(btn);
					jQuery('#singkron_asmas_lokal').on('click', function(){
						singkron_asmas_lokal();
					});
				}
			}		
			// Data Usulan Pokir
			else if(current_url.indexOf('/usulan/usulan-pokir') != -1)
			{		
				if(current_url.indexOf('/usulan/usulan-pokir/pengajuan') != -1){
					console.log('halaman Usulan Aspirasi Anggota Dewan (Pokir / Reses)');
					jQuery('.aksi-extension').remove();
					var btn = ''
						+'<div class="aksi-extension">'						
							+'<button style="margin-left: 20px;" class="btn btn-sm btn-danger" id="singkron_pokir_lokal">Singkron ke DB Lokal</button>'
						+'</div>';
					jQuery('.page-title').append(btn);
					jQuery('#singkron_pokir_lokal').on('click', function(){
						singkron_pokir_lokal();
					});
				}
				else if(current_url.indexOf('usulan/usulan-pokir/monitor') != -1)
				{
					console.log('halaman Usulan Aspirasi Anggota Dewan (Pokir / Reses)');
					jQuery('.aksi-extension').remove();
					var btn = ''
						+'<div class="aksi-extension">'						
							+'<button style="margin-left: 20px;" class="btn btn-sm btn-danger" id="singkron_pokir_lokal">Singkron ke DB Lokal</button>'
						+'</div>';
					jQuery('.page-title').append(btn);
					jQuery('#singkron_pokir_lokal').on('click', function(){
						singkron_pokir_lokal();
					});
				}
			}
			// Standar Harga
			else if(current_url.indexOf('/standar_harga') != -1)
			{	
				if ([2, 6, 10, 14].includes(_token.level_id) )
				{
					window.type_data_ssh = 'ssh';
					if(current_url.indexOf('/standar_harga/ssh') != -1){
						type_data_ssh = 'SSH';
					}else if(current_url.indexOf('/standar_harga/hspk') != -1){
						type_data_ssh = 'HSPK';
					}else if(current_url.indexOf('/standar_harga/asb') != -1){
						type_data_ssh = 'ASB';
					}else if(current_url.indexOf('/standar_harga/sbu') != -1){
						type_data_ssh = 'SBU';
					}
					jQuery('.aksi-extension').remove();
					var btn = ''
						+'<div class="aksi-extension">'
							+'<button style="margin-left: 20px;" class="btn btn-sm btn-warning" id="hapus_arsip_ssh">Kosongkan Arsip '+type_data_ssh+'</button>'
							+'<button style="margin-left: 20px;" class="btn btn-sm btn-danger" id="singkron_ssh_ke_lokal">Singkron '+type_data_ssh+' ke DB Lokal</button>'
							+'<button style="margin-left: 20px;" class="btn btn-sm btn-info" id="singkron_kategori_ke_lokal">Singkron Kelompok '+type_data_ssh+' ke DB Lokal</button>'
							+'<button style="margin-left: 20px;" class="btn btn-sm btn-primary" id="singkron_satuan_ke_lokal">Singkron Satuan ke DB Lokal</button>'
							+'<button style="margin-left: 20px;" class="btn btn-sm btn-danger" id="hapus_rek_all">Hapus Rekening '+type_data_ssh+'</button>'
						+'</div>';
					jQuery('.page-title').append(btn);
					var btn2 = ''
						+'<div class="aksi-extension">'
							+'<button style="margin-left: 20px;" class="btn btn-sm btn-danger" id="cek_duplikat_ssh">Cek Duplikat '+type_data_ssh+'</button>'
							+'<button style="margin-left: 20px;" class="btn btn-sm btn-warning" id="set_mulit_rek">Set Multi Rek. Belanja '+type_data_ssh+'</button>'
							+'<button style="margin-left: 20px;" class="btn btn-sm btn-primary" id="singkron_dari_db_lokal">Tarik '+type_data_ssh.toUpperCase()+' dari DB Lokal</button>'
						+'</div>';
					jQuery('#aksi-admin').append(btn2);				
					jQuery('#singkron_dari_db_lokal').on('click', function(){
						get_usulan_ssh_dari_lokal(type_data_ssh);
					});	
					jQuery('#singkron_ssh_ke_lokal').on('click', function(){
						singkron_ssh_ke_lokal(type_data_ssh);
					});
					jQuery('#singkron_satuan_ke_lokal').on('click', function(){
						singkron_satuan_ke_lokal();
					});
					jQuery('#singkron_kategori_ke_lokal').on('click', function(){
						show_loading();
						singkron_kategori_ke_lokal()
						.then(function(){
							alert('Berhasil singkron kategori standar harga!');
							hide_loading();
						})
					});
					jQuery('#hapus_arsip_ssh').on('click', function(){
						hapus_arsip_ssh(type_data_ssh);
					});
					jQuery('#hapus_rek_all').on('click', function(){
						hapus_rek_all(type_data_ssh);
					});
					jQuery('#cek_duplikat_ssh').on('click', function(){
						cek_duplikat_ssh(type_data_ssh);
					});
					jQuery('#set_mulit_rek').on('click', function(){
						set_mulit_rek();
					});						
					jQuery('#show_id_ssh').on('click', function(){
						show_id_ssh();
					});
					jQuery('#show_akun_ssh').on('click', function(){							
						show_akun_ssh();
					});						
					var modal = ''
						+'<div class="modal fade modal-extension" id="usulan-ssh" tabindex="-1" role="dialog" data-backdrop="static" aria-hidden="true" style="z-index: 99999">'
					        +'<div class="modal-dialog" style="min-width: 90%;" role="document">'
					            +'<div class="modal-content">'
					                +'<div class="modal-header bgpanel-theme">'
					                    +'<h4 class="modal-title" id="">Daftar Usulan Satuan Harga <span class="info-title"></span></h4>'
										+'<button type="button" class="btn-close" data-dismiss="modal" aria-label="Close"></button>'
					                +'</div>'
					                +'<div class="modal-body">'
					                  	+'<table class="table table-hover table-striped" id="usulan-ssh-table" style="width: 100%;">'
					                      	+'<thead>'
					                        	+'<tr>'
					                          		+'<th class="text-center"><input type="checkbox" id="select-all-usulan-ssh"></th>'
					                          		+'<th class="text-center">Kode Standar Harga Lokal</th>'
					                          		+'<th class="text-center">Jenis Usulan</th>'
					                          		+'<th class="text-center">Nama</th>'
					                          		+'<th class="text-center">Spesifikasi</th>'
					                          		+'<th class="text-center">Satuan</th>'
					                          		+'<th class="text-center">Harga</th>'
					                          		+'<th class="text-center">TKDN</th>'
					                          		+'<th class="text-center">Akun</th>'
					                        	+'</tr>'
					                      	+'</thead>'
					                      	+'<tbody></tbody>'
					                  	+'</table>'
					                +'</div>'
					                +'<div class="modal-footer">'
					                    +'<button type="button" class="btn btn-default" data-dismiss="modal">Tutup</button>'
					                    +'<button type="button" class="btn btn-danger" id="usulan-ssh-sipd">Simpan</button>'
					                +'</div>'
					            +'</div>'
					        +'</div>'
					    +'</div>'
						+'<div class="modal fade modal-extension" id="modal-extension" tabindex="-1" role="dialog" data-backdrop="static" aria-hidden="true" style="z-index: 99999; background: #0000003d;">'
							+'<div class="modal-dialog" style="max-width: 1200px;" role="document">'
								+'<div class="modal-content">'
									+'<div class="modal-header bgpanel-theme">'													
										+'<h4 class="modal-title text-center" style="font-weight: bold;" id="">Duplikat Standar Harga <span class="info-title"></span></h4>'
										+'<button type="button" class="btn-close" data-dismiss="modal" aria-label="Close"></button>'
									+'</div>'
									+'<div class="modal-body">'
										+'<table class="table table-bordered table-hover" id="table_duplikat">'
											+'<thead>'
												+'<tr>'
													+'<th class="text-center" style="font-weight: bold;">No</th>'
													+'<th class="text-center" style="font-weight: bold;"><input type="checkbox" id="select_all_hapus_ssh"></th>'
													+'<th class="text-center" style="font-weight: bold;">ID</th>'
													+'<th class="text-left" style="font-weight: bold;">Kode Standar Harga</th>'
													+'<th class="text-left" style="font-weight: bold; width: 200px">Uraian</th>'
													+'<th class="text-left" style="font-weight: bold; width: 200px">Spesifikasi</th>'
													+'<th class="text-center" style="font-weight: bold;">Satuan</th>'
													+'<th class="text-left" style="font-weight: bold;">Harga</th>'										
												+'</tr>'
											+'</thead>'
											+'<tbody></tbody>'
										+'</table>'
									+'</div>'
									+'<div class="modal-footer">'
										+'<button type="button" class="btn btn-danger" id="hapus-duplikat">Hapus Komponen</button>'
										+'<button type="button" class="btn btn-default" data-dismiss="modal">Tutup</button>'							
									+'</div>'
								+'</div>'
							+'</div>'
						+'</div>'
						+'<div class="modal fade modal-extension" id="modal-extension-rekening" role="dialog" data-backdrop="static" aria-hidden="true" style="z-index: 99999; background: #0000003d;">'
							+'<div class="modal-dialog" style="max-width: 1200px;" role="document">'
								+'<div class="modal-content">'
									+'<div class="modal-header bgpanel-theme">'
										+'<h3 class="fw-bolder m-0">Tambah Rekening</h4>'
										+'<button type="button" class="btn-close" data-dismiss="modal" aria-label="Close"></button>'
									+'</div>'
									+'<div class="modal-body">'
										+'<div id="table-extension-rekening-ket"></div>'
									+'</div>'
									+'<div class="modal-footer">'
										+'<button type="button" class="btn btn-primary" id="proses_simpan_multirek">Simpan</button>'
										+'<button type="button" class="btn btn-default" data-dismiss="modal">Tutup</button>'
									+'</div>'
								+'</div>'
							+'</div>'
						+'</div>';
					jQuery('body').append(modal);
					jQuery('#select_all_hapus_ssh').on('click', function(){
						var cek = jQuery(this).is(':checked');
						jQuery('#table_duplikat tbody tr input[type="checkbox"]').prop('checked', cek);
					});
					jQuery('#select-all-usulan-ssh').on('click', function(){
						if(jQuery(this).is(':checked')){
							jQuery('#usulan-ssh tbody input[type="checkbox"]').prop('checked', true);
						}else{
							jQuery('#usulan-ssh tbody input[type="checkbox"]').prop('checked', false);
						}
					});
					jQuery('#usulan-ssh-sipd').on('click', function(){
						singkron_usulan_ssh_dari_lokal_modal();
					});
					jQuery('#hapus-duplikat').on('click', function(){
						hapus_duplikat_ssh();
					});
					jQuery('body').on('click', '#select_all_akun', function(){
						var cek = jQuery(this).is(':checked');
						jQuery(this).closest('table').find('tbody tr input[type="checkbox"]').prop('checked', cek);
					});
					jQuery('#proses_simpan_multirek').on('click', function(){
						proses_simpan_multirek();
					});
				}		
			}
			// Renja Belanja
			else if(
				current_url.indexOf('/perencanaan/renja/') != -1
				|| current_url.indexOf('/penganggaran/anggaran/') != -1
			){
				window.global_is_anggaran = 0;
				if(current_url.indexOf('/penganggaran/anggaran/') != -1){
					window.global_is_anggaran = 1;
				}
				var id_skpd = getUrlVars("id_skpd");
				var rekap_suber_dana = ''
					+'<button style="margin-left: 20px;" class="btn btn-sm btn-success btn-outline" id="rekap_sumber_dana">'
						+'<i class="menu-eye m-r-5"></i> <span>Lihat Rekap Sumber Dana</span>'
					+'</button>';
					// +'<button style="margin-left: 20px;" class="btn btn-sm btn-warning btn-outline" id="singkron_indikator_sub">'
					// 	+'<i class="menu-download m-r-5"></i> <span>Singkron Master Indikator ke DB Lokal</span>'
					// +'</button>';
				var singkron_rka = ''
					+'<button style="margin-left: 20px;" class="btn btn-sm btn-warning btn-outline" id="open_modal_skpd">'
						+'<i class="menu-download m-r-5"></i> <span>Singkron RKA ke DB lokal</span>'
					+'</button>';
				// idunit=_token.unit;
				if(
					current_url.indexOf('/perencanaan/renja/cascading/rincian/sub-kegiatan') != -1
					|| current_url.indexOf('/penganggaran/anggaran/cascading/rincian/sub-kegiatan') != -1
				){
					console.log('halaman Rincian belanja SKPD');
					var rekap_suber_dana = ''
						+'<button style="margin-left: 20px;" class="btn btn-sm btn-success btn-outline" id="rekap_sumber_dana_hal_rinci">'
							+'<i class="menu-eye m-r-5"></i> <span>Lihat Rekap Sumber Dana</span>'
						+'</button>';
					var btn = ''
						+'<div class="aksi-extension">'
							+singkron_rka
							+rekap_suber_dana
						+'</div>';				
					jQuery('.page-title').append(btn);

					// tampilkan tombol import excel
					cek_tombol_tambah_rka();

					var modal = ''
						+'<div class="modal fade modal-extension" id="modal-extension-rekap-sumber-dana-sub-keg" tabindex="-1" role="dialog" data-backdrop="static" aria-hidden="true" style="z-index: 99999; background: #0000003d;">'
							+'<div class="modal-dialog" style="min-width: 1500px;" role="document">'
								+'<div class="modal-content">'
									+'<div class="modal-header bgpanel-theme">'
										+'<h3 class="fw-bolder m-0">Sinkronisasi Sub Kegiatan Renja Unit SKPD</h3>'
										+'<button type="button" class="btn-close" data-dismiss="modal" aria-label="Close"></button>'
									+'</div>'
									+'<div class="modal-body">'
										+'<div class="no_datatable">'
											+'<table class="table table-striped" id="table_sub_keg_modal_sumber_dana_rekap">'
												+'<thead>'
													+'<tr style="background: #666; font-weight: bold;" class="text-white">'
														+'<th class="text-center" colspan="2">Total Pagu Validasi</th>'
														+'<th class="text-right" id="rekap_total_pagu_validasi"></th>'
													+'</tr>'
													+'<tr style="background: #666; font-weight: bold;" class="text-white">'
														+'<th class="text-center" colspan="2">Total Pagu Rincian</th>'
														+'<th class="text-right" id="rekap_total_pagu_rincian"></th>'
													+'</tr>'
													+'<tr style="background: #666; font-weight: bold;" class="text-white">'
														+'<th class="text-center">Sumber Dana</th>'
														+'<th class="text-center">Pagu Sumber Dana Sub Kegiatan</th>'
														+'<th class="text-center">Pagu Sumber Dana Rincian</th>'
													+'</tr>'
												+'</thead>'
												+'<tbody></tbody>'
												+'<tfoot>'
													+'<tr style="background: #666; font-weight: bold;" class="text-white">'
														+'<th class="text-center">Total</th>'
														+'<th class="text-right" id="rekap_total_sumber_dana_pagu"></th>'
														+'<th class="text-right" id="rekap_total_sumber_dana_rinci"></th>'
													+'</tr>'
													+'<tr id="rekap_pemutakhiran_akun">'
														+'<td colspan="3"></td>'
													+'</tr>'
													+'<tr id="rekap_pemutakhiran_ssh">'
														+'<td colspan="3"></td>'
													+'</tr>'
												+'</tfoot>'
											+'</table>'
										+'</div>'
										+'<table class="table table-hover table-striped" id="table_sub_keg_modal_sumber_dana">'
											+'<thead>'
												+'<tr style="background: #666; font-weight: bold;" class="text-white">'
													+'<th class="text-left">Sub Kegiatan</th>'
													+'<th class="text-whrightite">Pagu Validasi</th>'
													+'<th class="text-right">Pagu Rincian</th>'
													+'<th class="text-center">Sumber Dana</th>'
												+'</tr>'
											+'</thead>'
											+'<tbody></tbody>'
										+'</table>'
									+'</div>'
									+'<div class="modal-footer">'
									+'<button type="button" class="btn btn-default" data-dismiss="modal">Tutup</button>'	
									+'</div>'
								+'</div>'
							+'</div>'
						+'</div>';
					jQuery('body').append(modal);
					jQuery('#open_modal_skpd').on('click', function(){
						if(confirm('Apakah anda yakin melakukan ini? data lama akan diupdate dengan data terbaru.')){
							var id_sub_bl = current_url.split('/').pop();
							sub_bl_view(id_sub_bl)
							.then(function(res){
								var newData = [];
								res.data.map(function(b, i){
									b.kode_bl = b.id_skpd+'.'+b.id_sub_skpd+'.'+b.id_program+'.'+b.id_giat;
									b.kode_sbl = b.kode_bl+'.'+b.id_sub_giat;
									if(!b.action){
										b.action = '';
									}
									if(!b.pagumurni){
										b.pagumurni = 0;
									}
									newData.push(b);
								});
								singkron_subgiat_modal(newData);
							})
						}
					});

					// rekap sumber dana halaman rincian
					jQuery('#rekap_sumber_dana_hal_rinci').on('click', function(){
						var id_sub_bl = current_url.split('/').pop();
						sub_bl_view(id_sub_bl)
						.then(function(res){
							var id_sub_skpd = '';
							res.data.map(function(b, i){
								id_sub_skpd = b.id_sub_skpd;
							});
							rekap_sumber_dana_sub_kegiatan({
								id_sub_bl: id_sub_bl,
								id_sub_skpd: id_sub_skpd
							});
						});
					});
				}else if(
					current_url.indexOf('/perencanaan/renja/cascading/belanja?id_skpd='+id_skpd) != -1
					|| current_url.indexOf('/penganggaran/anggaran/cascading/belanja?id_skpd='+id_skpd) != -1
				){
					// run_script('window.ext_url = "'+chrome.runtime.getURL('')+'"');					
					// injectScript( chrome.runtime.getURL('/js/content/renja/renja.js'), 'html');
					console.log('halaman Renja per SKPD');
					singkron_rka += ''
						+'<button style="margin-left: 20px;" class="btn btn-sm btn-danger btn-outline" id="get_renja_lokal">'
							+'<i class="menu-download m-r-5"></i> <span>Tarik RENJA dari DB lokal</span>'
						+'</button>';
					window.idunitskpd = id_skpd;
					
					var modal = ''
						+'<div class="modal fade modal-extension" id="modal-extension" tabindex="-1" role="dialog" data-backdrop="static" aria-hidden="true" style="z-index: 99999; background: #0000003d;">'
							+'<div class="modal-dialog" style="max-width: 900px;" role="document">'
								+'<div class="modal-content">'
									+'<div class="modal-header bgpanel-theme">'
										+'<h3 class="fw-bolder m-0">Sinkronisasi Sub Kegiatan Renja Unit SKPD</h4>'
										+'<button type="button" class="btn-close" data-dismiss="modal" aria-label="Close"></button>'
									+'</div>'
									+'<div class="modal-body">'
										+'<table class="table table-bordered table-hover" id="table-extension">'
											+'<thead>'
												+'<tr>'
													+'<th class="text-center" style="font-weight: bold;"><input type="checkbox" id="modal_cek_all"></th>'												
													+'<th class="text-left" style="font-weight: bold;">Sub Kegiatan</th>'
													+'<th class="text-center" style="font-weight: bold;">Keterangan</th>'											
												+'</tr>'
											+'</thead>'
											+'<tbody></tbody>'
										+'</table>'
									+'</div>'
									+'<div class="modal-footer">'
										+'<button type="button" class="btn btn-primary" id="proses-extension">Singkronisasi Data SKPD</button>'
										+'<button type="button" class="btn btn-default" data-dismiss="modal">Tutup</button>'							
									+'</div>'
								+'</div>'
							+'</div>'
						+'</div>'
						+'<div class="modal fade modal-extension" id="modal-extension-renja-lokal" tabindex="-1" role="dialog" data-backdrop="static" aria-hidden="true" style="z-index: 99999; background: #0000003d;">'
							+'<div class="modal-dialog" style="max-width: 1200px;" role="document">'
								+'<div class="modal-content">'
									+'<div class="modal-header bgpanel-theme">'
										+'<h3 class="fw-bolder m-0">Sinkronisasi Sub Kegiatan Renja WP-SIPD</h4>'
										+'<button type="button" class="btn-close" data-dismiss="modal" aria-label="Close"></button>'
									+'</div>'
									+'<div class="modal-body">'
										+'<table class="table table-bordered table-hover" id="table-extension-renja-lokal">'
											+'<thead>'
												+'<tr>'
													+'<th class="text-center" style="font-weight: bold;"><input type="checkbox" id="modal_cek_all"></th>'
													+'<th class="text-left" style="font-weight: bold;">Perangkat Daerah</th>'
													+'<th class="text-left" style="font-weight: bold;">Program</th>'
													+'<th class="text-left" style="font-weight: bold;">Kegiatan</th>'
													+'<th class="text-left" style="font-weight: bold;">Sub Kegiatan</th>'
													+'<th class="text-left" style="font-weight: bold;">Keterangan</th>'											
												+'</tr>'
											+'</thead>'
											+'<tbody></tbody>'
										+'</table>'
									+'</div>'
									+'<div class="modal-footer">'
										+'<button type="button" class="btn btn-danger" id="hapus-sub-keg">Hapus Sub Kegiatan Not Exist</button>'
										+'<button type="button" class="btn btn-primary" id="proses-extension-renja-lokal">Proses</button>'
										+'<button type="button" class="btn btn-default" data-dismiss="modal">Tutup</button>'							
									+'</div>'
								+'</div>'
							+'</div>'
						+'</div>'
						+'<div class="modal fade modal-extension" id="modal-extension-rekap-sumber-dana-sub-keg" tabindex="-1" role="dialog" data-backdrop="static" aria-hidden="true" style="z-index: 99999; background: #0000003d;">'
							+'<div class="modal-dialog" style="min-width: 1500px;" role="document">'
								+'<div class="modal-content">'
									+'<div class="modal-header bgpanel-theme">'
									+'<h3 class="fw-bolder m-0">Sinkronisasi Sub Kegiatan Renja Unit SKPD</h4>'
									+'<button type="button" class="btn-close" data-dismiss="modal" aria-label="Close"></button>'
									+'</div>'
									+'<div class="modal-body">'
										+'<div class="no_datatable">'
											+'<table class="table table-hover table-striped" id="table_sub_keg_modal_sumber_dana_rekap">'
												+'<thead>'
													+'<tr style="background: #666; font-weight: bold;" class="text-white">'
														+'<th class="text-center" colspan="2">Total Pagu Validasi</th>'
														+'<th class="text-right" id="rekap_total_pagu_validasi"></th>'
													+'</tr>'
													+'<tr style="background: #666; font-weight: bold;" class="text-white">'
														+'<th class="text-center" colspan="2">Total Pagu Rincian</th>'
														+'<th class="text-right" id="rekap_total_pagu_rincian"></th>'
													+'</tr>'
													+'<tr style="background: #666; font-weight: bold;" class="text-white">'
														+'<th class="text-center">Sumber Dana</th>'
														+'<th class="text-center">Pagu Sumber Dana Sub Kegiatan</th>'
														+'<th class="text-center">Pagu Sumber Dana Rincian</th>'
													+'</tr>'
												+'</thead>'
												+'<tbody></tbody>'
												+'<tfoot>'
													+'<tr style="background: #666; font-weight: bold;" class="text-white">'
														+'<th class="text-center">Total</th>'
														+'<th class="text-right" id="rekap_total_sumber_dana_pagu"></th>'
														+'<th class="text-right" id="rekap_total_sumber_dana_rinci"></th>'
													+'</tr>'
												+'</tfoot>'
											+'</table>'
										+'</div>'
										+'<table class="table table-hover table-striped" id="table_sub_keg_modal_sumber_dana">'
											+'<thead>'
												+'<tr style="background: #666; font-weight: bold;" class="text-white">'
													+'<th class="text-left">Sub Kegiatan</th>'
													+'<th class="text-whrightite">Pagu Validasi</th>'
													+'<th class="text-right">Pagu Rincian</th>'
													+'<th class="text-center">Sumber Dana</th>'
												+'</tr>'
											+'</thead>'
											+'<tbody></tbody>'
										+'</table>'
									+'</div>'
									+'<div class="modal-footer">'
									+'<button type="button" class="btn btn-default" data-dismiss="modal">Tutup</button>'	
									+'</div>'
								+'</div>'
							+'</div>'
						+'</div>';
					jQuery('body').append(modal);			
					jQuery('body').on('click', '#modal_cek_all', function(){
						var cek = jQuery(this).is(':checked');
						jQuery(this).closest('table').find('tbody tr input[type="checkbox"]').prop('checked', cek);
					});				
					jQuery('.aksi-extension').remove();
					var btn = ''
						+'<div class="aksi-extension">'						
							+'<label><input type="checkbox" id="only_pagu"> Hanya Pagu SKPD</label>'
							+singkron_rka
							+rekap_suber_dana
						+'</div>';
					jQuery('.page-title').append(btn);
					jQuery('#get_renja_lokal').on('click', function(){
						get_renja_lokal();
					});
					jQuery('#open_modal_skpd').on('click', function(){
						open_modal_subgiat(id_skpd);
					});
					jQuery('#proses-extension-renja-lokal').on('click', function(){
						proses_modal_renja();
					});
					jQuery('#hapus-sub-keg').on('click', function(){
						hapus_modal_renja();
					});
					
					jQuery('#proses-extension').on('click', function(){
						singkron_subgiat_modal();
					});

					// rekap sumber dana di halaman daftar sub kegiatan per skpd
					jQuery('#rekap_sumber_dana').on('click', function(){						
						rekap_sumber_dana_sub_kegiatan();
					});		
					if(jQuery('#singkron_master_cse').length == 0){
						var master_html = ''
							+'<button type="button" class="btn btn-sm btn-primary" id="singkron_master_cse" style="margin-left: 5px;">Singkron Data Master ke DB Lokal</button>'
							+'<select class="form-control" style="width: 300px; margin-left: 5px;" id="data_master_cse">'
								+'<option value="">Pilih Data Master</option>'
								+'<option value="penerima_bantuan">Master Data Penerima Bantuan</option>'
								+'<option value="alamat">Master Data Provinsi, Kabupaten/Kota, Kecamatan, Desa/Kelurahan</option>'
							+'</select>';
						jQuery('#aksi-admin').append(master_html);
						jQuery('#singkron_master_cse').on('click', function(){
							var val = jQuery('#data_master_cse').val();
							if(val == ''){
								alert('Data Master tidak boleh kosong!');
							}else{
								singkron_master_cse(val);
							}
						});
					}
				}
				else if(
					current_url.indexOf('/perencanaan/renja/cascading') != -1
					|| current_url.indexOf('/penganggaran/anggaran/cascading') != -1
				){				
					console.log('halaman Renja list SKPD oleh admin TAPD');
					var modal = ''
						+'<div class="modal fade modal-extension" id="modal-extension" tabindex="-1" role="dialog" data-backdrop="static" aria-hidden="true" style="z-index: 99999;">'
							+'<div class="modal-dialog modal-dialog-centered" style="max-width: 1500px; width: 94vw;" role="document">'
								+'<div class="modal-content sipd-modern-modal">'
									+'<div class="modal-header sipd-modal-header">'
										+'<div class="sipd-modal-title-wrap">'
											+'<div class="sipd-modal-icon">🔄</div>'
											+'<div>'
												+'<h4 class="sipd-modal-title">Sinkronisasi Renja Unit SKPD</h4>'
												+'<p class="sipd-modal-subtitle">Pilih perangkat daerah untuk backup RKA atau kelola status kunci sub kegiatan</p>'
											+'</div>'
										+'</div>'
										+'<button type="button" class="btn-close sipd-btn-close" data-dismiss="modal" data-bs-dismiss="modal" aria-label="Close">✕</button>'
									+'</div>'
									+'<div class="modal-body sipd-modal-body">'
										+'<table class="table sipd-table-modern" id="table-extension">'
											+'<thead>'
												+'<tr>'
													+'<th class="text-center" style="width: 45px;"><input type="checkbox" id="modal_cek_all" class="sipd-custom-checkbox" title="Pilih Semua"></th>'
													+'<th>Perangkat Daerah (SKPD)</th>'
													+'<th style="width: 380px;">Metrik & Status</th>'
												+'</tr>'
											+'</thead>'
											+'<tbody></tbody>'
										+'</table>'
									+'</div>'
									+'<div class="modal-footer sipd-modal-footer">'
										+'<div class="sipd-footer-left">'
											+'<button type="button" class="btn sipd-btn-ghost" data-dismiss="modal" data-bs-dismiss="modal">Tutup</button>'
										+'</div>'
										+'<div class="sipd-footer-right">'
											+'<div class="sipd-dropdown">'
												+'<button type="button" class="btn sipd-btn-secondary sipd-dropdown-toggle">🔒 Kelola Kunci ▾</button>'
												+'<div class="sipd-dropdown-menu">'
													+'<div class="sipd-dropdown-header">Kunci / Buka Tambah Kegiatan</div>'
													+'<button type="button" class="sipd-dropdown-item text-danger setting-kegiatan" id="kunci-tambah-kegiatan">🔒 Kunci Tambah Kegiatan</button>'
													+'<button type="button" class="sipd-dropdown-item text-success setting-kegiatan" id="buka-tambah-kegiatan">🔓 Buka Tambah Kegiatan</button>'
													+'<div class="sipd-dropdown-divider"></div>'
													+'<div class="sipd-dropdown-header">Kunci / Buka Sub Kegiatan</div>'
													+'<button type="button" class="sipd-dropdown-item text-danger setting-kegiatan" id="kunci-kegiatan">🔒 Kunci Kegiatan</button>'
													+'<button type="button" class="sipd-dropdown-item text-success setting-kegiatan" id="buka-kegiatan">🔓 Buka Kegiatan</button>'
												+'</div>'
											+'</div>'
											+'<div class="sipd-dropdown">'
												+'<button type="button" class="btn sipd-btn-secondary sipd-dropdown-toggle">🛠️ Pemeliharaan ▾</button>'
												+'<div class="sipd-dropdown-menu">'
													+'<button type="button" class="sipd-dropdown-item" id="validasi-sub-keg">✅ Validasi Sub Kegiatan</button>'
													+'<button type="button" class="sipd-dropdown-item" id="tarik-data-lokal">📥 Tarik Data dari DB Lokal</button>'
													+'<div class="sipd-dropdown-divider"></div>'
													+'<button type="button" class="sipd-dropdown-item text-danger" id="hapus-sub-keg">🗑️ Hapus Sub Kegiatan Not Exist</button>'
												+'</div>'
											+'</div>'
											+'<button type="button" class="btn sipd-btn-primary" id="proses-extension">'
												+'<span>📥 Backup Data ke DB Lokal</span>'
											+'</button>'
										+'</div>'
									+'</div>'
								+'</div>'
							+'</div>'
						+'</div>';	
					jQuery('body').append(modal);			
					jQuery('#modal_cek_all').on('click', function(){
						var cek = jQuery(this).is(':checked');
						jQuery('#table-extension tbody tr input[type="checkbox"]').prop('checked', cek);
					});	
					jQuery('#proses-extension').on('click', function(){
						singkron_skpd_modal();
					});
					jQuery('#rekap_sumber_dana').on('click', function(){						
						rekap_sumber_dana_sub_kegiatan();
					});
					jQuery('.setting-kegiatan').on('click', function(){
						var id = jQuery(this).attr('id');
						proses_setting_kegiatan(id);
					});
					jQuery('#tarik-data-lokal').on('click', function(){
						proses_setting_kegiatan('buka-tambah-kegiatan', true);
					});
					jQuery('#hapus-sub-keg').on('click', function(){
						proses_setting_kegiatan('hapus-sub-kegiatan', true);
					});
					jQuery('#validasi-sub-keg').on('click', function(){
						proses_setting_kegiatan('validasi-sub-kegiatan');
					});
					jQuery('.aksi-extension').remove();
					jQuery('.aksi-extension-inline').remove();
					var singkron_rka_btn = ''
						+'<button id="open_modal_skpd" class="sipd-btn-sync" title="Buka modal sinkronisasi RKA">'
							+'<span>📥 Singkron RKA ke DB lokal</span>'
						+'</button>';
					var btn = ''
						+'<div class="aksi-extension" style="display: inline-flex; align-items: center; gap: 10px; margin: 0;">'						
							+'<label class="sipd-toggle-switch" title="Hanya sinkronkan pagu SKPD">'
								+'<input type="checkbox" id="only_pagu">'
								+'<span class="sipd-toggle-track"><span class="sipd-toggle-thumb"></span></span>'
								+'<span class="sipd-toggle-text">Hanya Pagu</span>'
							+'</label>'
							+singkron_rka_btn
						+'</div>';				

					// Tambahkan ke floating toolbar SIPD Tools
					jQuery('#sipd-tools-buttons').html(btn);

					// Event handler untuk tombol sinkron
					jQuery('body').off('click', '#open_modal_skpd').on('click', '#open_modal_skpd', function(){
						if(window.sipdBackendReady === false){
							var go = confirm('⚠️ PERINGATAN: Backend lokal terdeteksi OFFLINE atau belum siap!\n\nTarget URL: ' + config.url_server_lokal + '\n\nJika proses sinkronisasi dijalankan, pengiriman data ke DB lokal akan gagal.\n\nApakah Anda tetap ingin membuka modal sinkronisasi?');
							if(!go) return;
						}
						window.idunitskpd=0;
						open_modal_skpd();
					});
				}
			}
			// Pendapatan
			else if(current_url.indexOf('/pendapatan') != -1){
				console.log('halaman pendapatan');
				jQuery('.aksi-extension').remove();
				var btn = ''
					+'<div class="aksi-extension" style="display: inline-flex; align-items: center; gap: 10px; margin: 0;">'
						+'<button type="button" id="singkron_pendapatan_lokal" class="sipd-btn-sync" title="Backup data Pendapatan Daerah ke DB Lokal">'
							+'<span>📥 Singkron Pendapatan ke DB Lokal</span>'
						+'</button>'
					+'</div>';
				jQuery('#sipd-tools-buttons').html(btn);
				if(jQuery('.page-title').length > 0){
					jQuery('.page-title').append(
						'<div class="aksi-extension">'
							+'<button style="margin-left: 20px;" class="btn btn-sm btn-danger" id="singkron_pendapatan_lokal_inline">Singkron ke DB Lokal</button>'
						+'</div>'
					);
				}
				jQuery('body').off('click', '#singkron_pendapatan_lokal, #singkron_pendapatan_lokal_inline').on('click', '#singkron_pendapatan_lokal, #singkron_pendapatan_lokal_inline', function(){
					singkron_pendapatan_lokal();
				});
			}
			// Pembiayaan
			else if(current_url.indexOf('/pembiayaan') != -1)
			{
				if(current_url.indexOf('/pembiayaan/penerimaan') != -1){
					tipe = 'penerimaan';
					jQuery('.aksi-extension').remove();
					var btn = ''
						+'<div class="aksi-extension" style="display: inline-flex; align-items: center; gap: 10px; margin: 0;">'
							+'<button type="button" id="singkron_pembiayaan_lokal" class="sipd-btn-sync" title="Backup Pembiayaan Penerimaan ke DB Lokal">'
								+'<span>📥 Singkron Penerimaan ke DB Lokal</span>'
							+'</button>'
						+'</div>';
					jQuery('#sipd-tools-buttons').html(btn);
					if(jQuery('.page-title').length > 0){
						jQuery('.page-title').append(
							'<div class="aksi-extension">'
								+'<button style="margin-left: 20px;" class="btn btn-sm btn-danger" id="singkron_pembiayaan_lokal_inline">Singkron Penerimaan ke DB Lokal</button>'
							+'</div>'
						);
					}
					jQuery('body').off('click', '#singkron_pembiayaan_lokal, #singkron_pembiayaan_lokal_inline').on('click', '#singkron_pembiayaan_lokal, #singkron_pembiayaan_lokal_inline', function(){
						singkron_pembiayaan_lokal('penerimaan');
					});
				}
				else if(current_url.indexOf('/pembiayaan/pengeluaran') != -1){
					tipe = 'pengeluaran';
					jQuery('.aksi-extension').remove();
					var btn = ''
						+'<div class="aksi-extension" style="display: inline-flex; align-items: center; gap: 10px; margin: 0;">'
							+'<button type="button" id="singkron_pembiayaan_lokal" class="sipd-btn-sync" title="Backup Pembiayaan Pengeluaran ke DB Lokal">'
								+'<span>📥 Singkron Pengeluaran ke DB Lokal</span>'
							+'</button>'
						+'</div>';
					jQuery('#sipd-tools-buttons').html(btn);
					if(jQuery('.page-title').length > 0){
						jQuery('.page-title').append(
							'<div class="aksi-extension">'
								+'<button style="margin-left: 20px;" class="btn btn-sm btn-danger" id="singkron_pembiayaan_lokal_inline">Singkron Pengeluaran ke DB Lokal</button>'
							+'</div>'
						);
					}
					jQuery('body').off('click', '#singkron_pembiayaan_lokal, #singkron_pembiayaan_lokal_inline').on('click', '#singkron_pembiayaan_lokal, #singkron_pembiayaan_lokal_inline', function(){
						singkron_pembiayaan_lokal('pengeluaran');
					});
				}
			}
			// Edit perangkat daerah
			else if(current_url.indexOf('/new-sub-skpd/edit/') != -1)
			{
				console.log('halaman edit SKPD');
				if(jQuery('#status_kepala').length >= 1){
					jQuery('.aksi-extension').remove();
					var input_anggaran = jQuery('#pengaturan_akses').val();
					var checked = 'checked';
					if(input_anggaran == 'false'){
						checked = '';
					}
					var btn = ''
						+'<div class="aksi-extension row mb-6">'
							+'<label class="col-lg-4 col-form-label fw-bold fs-6">Aksi Chrome Extension</label>'
							+'<div class="col-lg-8 fv-row">'
								+'<label><input type="checkbox" '+checked+' id="input_anggaran_ce" class="form-check-input"> Input Anggaran</label>'
								+'<button type="button" style="margin-left: 20px;" class="btn btn-sm btn-warning" id="edit_skpd_ce">Edit by Chrome Extension</button>'
							+'</div>'
						+'</div>';
					jQuery('#status_kepala').closest('div.row').after(btn);
					jQuery('#edit_skpd_ce').on('click', function(){
						edit_skpd_ce();
					});
				}else{
					cek_reload = 'iya';
				}
			}
			// Halaman APBD Penjabaran untuk backup APBD per jadwal
			else if(current_url.indexOf('/laporan/rekap') != -1)
			{
				console.log('halaman laporan/rekap');
				jQuery('.aksi-extension').remove();
				var btn = ''
					+'<div class="aksi-extension">'						
						+'<button style="margin-left: 20px;" class="btn btn-sm btn-warning" id="singkron_apbd_per_jadwal">Singkron APBD Per Jadwal</button>'
					+'</div>';
				jQuery('.page-title').append(btn);
				jQuery('#singkron_apbd_per_jadwal').on('click', function(){
					get_apbd_per_jadwal();
				});

				var modal = ''
					+'<div class="modal fade modal-extension" id="modal-extension" tabindex="-1" role="dialog" data-backdrop="static" aria-hidden="true" style="z-index: 99999; background: #0000003d;">'
						+'<div class="modal-dialog" style="max-width: 900px;" role="document">'
							+'<div class="modal-content">'
								+'<div class="modal-header bgpanel-theme">'
									+'<h3 class="fw-bolder m-0">Sinkronisasi APBD Per Jadwal</h4>'
									+'<button type="button" class="btn-close" data-dismiss="modal" aria-label="Close"></button>'
								+'</div>'
								+'<div class="modal-body">'
									+'<table class="table table-bordered table-hover" id="table-extension">'
										+'<thead>'
											+'<tr>'
												+'<th class="text-center" style="font-weight: bold; max-width: 40px;"><input type="checkbox" id="modal_cek_all"></th>'
												+'<th class="text-center" style="font-weight: bold;">ID Jadwal</th>'
												+'<th class="text-center" style="font-weight: bold;">Tahapan</th>'
												+'<th class="text-center" style="font-weight: bold;">Nama Jadwal</th>'
												+'<th class="text-center" style="font-weight: bold;">Mulai - Selesai</th>'
											+'</tr>'
										+'</thead>'
										+'<tbody></tbody>'
									+'</table>'
								+'</div>'
								+'<div class="modal-footer">'
									+'<button type="button" class="btn btn-sm btn-primary" id="proses-extension">Backup Data ke DB Lokal</button>'
									+'<button type="button" class="btn btn-sm btn-default" data-dismiss="modal">Tutup</button>'							
								+'</div>'
							+'</div>'
						+'</div>'
					+'</div>';	
				jQuery('body').append(modal);

				jQuery('#proses-extension').on('click', function(){
					singkron_apbd_per_jadwal_modal();
				});
			}
			if(cek_reload != 'iya'){
				cek_reload = false;
			}
		// jika halaman login
		}else if(
			current_url.indexOf('/landing-page') != -1
			|| current_url.indexOf('/tahun/list') != -1
		){
			cek_reload = false;
		}else if(current_url.indexOf('/masuk') != -1){
			cek_reload = false;
		}else if(current_url.indexOf('/auth/login') != -1){
			var lihat_pass = ''
				// +'<label style="margin-top: 15px; margin-bottom: 15px;"><input type="checkbox" onclick="lihat_password(this)"> Lihat Password</label>'
				+'<a class="btn btn-lg btn-warning w-100" id="login-ext" style="margin-top: 20px; border-radius: 8px;">Login Chrome Extension</a>';
			var password = jQuery('input[name="password"]');
			if(
				password.length >= 1
				&& jQuery('#login-ext').length < 1
			){
				password.parent().append(lihat_pass);
				cek_reload = false;
				jQuery('#prov-autocomplete').after('<span style="color: red; font-weight: bold" id="id_prov"></span>')
				jQuery('#prov-autocomplete').on('change paste keyup', function(){
					var prov = jQuery(this).val();
					console.log('get_prov_login', prov);
					if(prov == ''){
						return;
					}
					get_prov_login()
					.then(function(prov_all){
						prov_all.map(function(b, i){
							if(b.nama_daerah == prov){
								jQuery('#id_prov').html('id_prov = '+b.id_daerah+' | kode = '+b.kode_ddn+' | '+b.nama_daerah);
								jQuery('#id_prov').attr('id_prov', b.id_daerah);
							}
						});
					});
				});
				jQuery('#kabkot-autocomplete').after('<span style="color: red; font-weight: bold" id="id_kab"></span>')
				jQuery('#kabkot-autocomplete').on('change paste keyup', function(){
					var id_prov = jQuery('#id_prov').attr('id_prov');
					var kab = jQuery(this).val();
					console.log('get_kab_login', kab, id_prov);
					if(kab == '' || typeof id_prov == 'undefined' || id_prov == ''){
						return;
					}
					get_kab_login(id_prov)
					.then(function(kab_all){
						kab_all.map(function(b, i){
							if(b.nama_daerah == kab){
								jQuery('#id_kab').html('id_kab = '+b.id_daerah+' | kode = '+b.kode_ddn+' | '+b.nama_daerah);
							}
						});
					});
				});

				var lihat_id = ''
					+'<span style="margin-top: 15px; margin-bottom: 15px;" class="btn btn-sm btn-info" id="lihat_id_daerah"> Lihat ID daerah</span>';
				jQuery('label[for="prov-autocomplete"]').before(lihat_id);
				jQuery('#lihat_id_daerah').on('click', function(){
					lihat_id_daerah();
				});
			}
		}

		// ulangi cek url jika elemen belum siap (maksimal 5x percobaan)
		if(cek_reload && nomor <= 5){
			current_url = window.location.href;
			cekUrl(current_url, nomor+1);
		}
	}, 1000);
}