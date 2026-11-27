// Intercept fetch & XHR untuk capture live token dari request SIPD
if(!window._fetch_interceptor_installed){
	window._fetch_interceptor_installed = true;
	try {
		var _origFetch = window.fetch;
		window.fetch = function() {
			try {
				var args = arguments;
				var url = typeof args[0] === 'string' ? args[0] : (args[0] && args[0].url ? args[0].url : '');
				var opts = args[1] || {};
				var token = null;

				// 1. Cek dari opts.headers
				if(opts.headers){
					if(typeof opts.headers.get === 'function'){
						token = opts.headers.get('authorization') || opts.headers.get('Authorization') || opts.headers.get('x-access-token');
					} else if(Array.isArray(opts.headers)){
						opts.headers.forEach(function(pair){
							if(pair[0] && pair[0].toLowerCase() === 'authorization'){
								token = pair[1];
							}
						});
					} else if(typeof opts.headers === 'object'){
						for(var hk in opts.headers){
							if(hk.toLowerCase() === 'authorization' || hk.toLowerCase() === 'x-access-token'){
								token = opts.headers[hk];
								break;
							}
						}
					}
				}
				// 2. Cek jika args[0] adalah Request object
				if(!token && args[0] && args[0].headers && typeof args[0].headers.get === 'function'){
					token = args[0].headers.get('authorization') || args[0].headers.get('Authorization') || args[0].headers.get('x-access-token');
				}

				if(token && typeof token === 'string' && token.length > 15){
					window._live_token = token.replace('Bearer ', '').trim();
					localStorage.setItem('sipd-jwt-token', window._live_token);
					console.log('SIPD LIVE TOKEN CAPTURED FROM FETCH:', window._live_token.substring(0, 25) + '...');
					window.postMessage({ command: 'token_captured', data: { token: window._live_token, url: url } }, '*');
				}
			} catch(err){}

			return _origFetch.apply(this, arguments).then(function(response){
				try {
					if(url && (url.indexOf('/auth/refresh') !== -1 || url.indexOf('/auth/me') !== -1)){
						response.clone().json().then(function(body){
							var t = body.token || body.access_token || (body.data && (body.data.token || body.data.access_token));
							if(t && typeof t === 'string' && t.length > 15){
								t = t.replace('Bearer ', '').trim();
								window._live_token = t;
								localStorage.setItem('sipd-jwt-token', t);
								console.log('SIPD LIVE TOKEN CAPTURED FROM REFRESH RESPONSE:', t.substring(0, 25) + '...');
								window.postMessage({ command: 'token_captured', data: { token: t, url: url } }, '*');
							}
						}).catch(function(){});
					}
				} catch(e){}
				return response;
			});
		};

		var _origOpen = XMLHttpRequest.prototype.open;
		var _origSetHeader = XMLHttpRequest.prototype.setRequestHeader;
		XMLHttpRequest.prototype.open = function() {
			this._req_url = arguments[1];
			return _origOpen.apply(this, arguments);
		};
		XMLHttpRequest.prototype.setRequestHeader = function(header, value) {
			try {
				var hLower = (header || '').toLowerCase();
				if(hLower === 'authorization' || hLower === 'x-access-token' || hLower.indexOf('token') !== -1){
					if(value && typeof value === 'string' && value.length > 15){
						window._live_token = value.replace('Bearer ', '').trim();
						localStorage.setItem('sipd-jwt-token', window._live_token);
						console.log('SIPD LIVE TOKEN CAPTURED FROM XHR:', window._live_token.substring(0, 25) + '...');
						window.postMessage({ command: 'token_captured', data: { token: window._live_token, url: this._req_url } }, '*');
					}
				}
			} catch(err){}
			return _origSetHeader.apply(this, arguments);
		};
	} catch(e){}
}

function cek_extension() {
	if(typeof Image2 == 'undefined'){
		window.Image2 = Image;
	}
	window.Image = function(){ return {} };
	setTimeout(function(){
		window.Image = Image2;
		console.log('set Image');
	}, 15000);
}

// dirun pertama sebelum yg lain
cek_extension();

window.addEventListener('message', function(event) {
	var command = event.data.command;
	var opsi = event.data.data;
	console.log('run_script', event.data);
	switch(command) {
		case 'run':
			try {
				if(typeof opsi === 'string'){
					if(opsi.indexOf('window._token =') !== -1){
						var rawVal = opsi.replace('window._token =', '').trim();
						window._token = (rawVal === 'false' || rawVal === '') ? false : JSON.parse(rawVal);
					} else if(opsi.indexOf('window.ext_url =') !== -1){
						window.ext_url = opsi.replace('window.ext_url =', '').replace(/['"]/g, '').trim();
					} else {
						console.log('run_script (CSP safe):', opsi);
					}
				}
			} catch(e) {
				console.log('run_script error:', e);
			}
			break;
		case 'cek_extension':
			if(opsi == 'image'){
				cek_extension();
			}
			break;
		case 'login_sipd':
			if(typeof login_sipd == 'function') login_sipd();
			break;
		case 'ganti_tahun':
			if(typeof ganti_tahun == 'function') ganti_tahun();
			break;
		case 'logout':
			if(typeof logout == 'function') logout();
			break;
		case 'hapus_cookies':
			if(typeof hapus_cookies == 'function') hapus_cookies();
			break;
    	case 'show_modal':
    		if(!opsi){
	    		window.options_datatable = {
					"aoColumnDefs": [
				        { "bSortable": false, "aTargets": [ 0 ] }, 
				        { "bSearchable": false, "aTargets": [ 0 ] }
				    ],
				    "order": [[2, 'asc'], [3, 'asc']],
					lengthMenu: [[5, 20, 100, -1], [5, 20, 100, "All"]]
				};
				jQuery('#modal-extension').modal('show');
			}else{
	    		window.options_datatable = {
					"aoColumnDefs": [
				        { "bSortable": false, "aTargets": [ 0 ] }, 
				        { "bSearchable": false, "aTargets": [ 0 ] }
				    ],
					lengthMenu: [[5, 20, 100, -1], [5, 20, 100, "All"]]
				};
				jQuery('#'+opsi.id).modal('show');
			}
			break;
    	case 'hide_modal':
    		if(!opsi){
				jQuery('#modal-extension').modal('hide');
			}else{
				jQuery('#'+opsi.id).modal('hide');
			}
			break;
    	case 'config':
    		// merubah settingan config
    		for(var i in config){
    			if(opsi[i] && i !== 'sipd_url'){
    				config[i] = opsi[i];
    			}
    		}
			config.sipd_url = "https://sipd.kemendagri.go.id/penganggaran/";
			break;
    	case 'show_modal_sm':
    		window.options_datatable = {
				"aoColumnDefs": [
			        { "bSortable": false, "aTargets": [ 0 ] }, 
			        { "bSearchable": false, "aTargets": [ 0 ] }
			    ],
				lengthMenu: [[10, 25, 50, 100, -1], [10, 25, 50, 100, "All"]]
			};
    		if(opsi){
    			if(opsi.order){
    				options_datatable.order = opsi.order;
    			}
    		}
			try {
				if(window.bootstrap && window.bootstrap.Modal){
					var mEl = document.getElementById('modal-extension');
					if(mEl){
						var bModal = window.bootstrap.Modal.getOrCreateInstance(mEl);
						bModal.show();
					}
				} else if(jQuery && typeof jQuery.fn.modal === 'function'){
					jQuery('#modal-extension').modal('show');
				} else {
					jQuery('#modal-extension').addClass('show').css('display', 'block');
				}
			} catch(e){
				console.error('Error showing modal-extension:', e);
				jQuery('#modal-extension').addClass('show').css('display', 'block');
			}
			break;
    	case 'show_modal_usulan_ssh':
    		window.options_datatable = {
    			'columnDefs': [
    				{ 'width': '300px', 'targets': 6 }, 
    				{ orderable: false, targets: 1 }], 
    				lengthMenu: [ [10, 250, 500, -1], [10, 250, 500, 'All'] 
    			]
    		};
    		jQuery("#usulan-ssh").modal("show");
    		console.log('tampilkan popup usulan ssh');
			break;
    	case 'show_modal_sumber_dana':
    		window.options_datatable = { lengthMenu: [[20, 50, 100, -1], [20, 50, 100, "All"]] };
    		jQuery("#modal-extension-rekap-sumber-dana-sub-keg").modal("show");
    		console.log('tampilkan popup rekap sumber dana');
			break;
	}
});