/* Tracker map layer: a small Leaflet-style wrapper around MapLibre GL JS (BSD-3-Clause, see maplibre-LICENSE.txt).
   Written for Tracker. It gives the app rotation and tilt while keeping the simple marker/route calls. */
(function(){
var ml=window.maplibregl,uid=0;
function ll(a){return Array.isArray(a)?{lat:a[0],lng:a[1]}:a}
function Marker(p,o){this._ll=ll(p);this._o=o||{};this._ic=this._o.icon}
Marker.prototype.addTo=function(m){this._map=m;this._build();return this};
Marker.prototype._build=function(){var ic=this._ic||{w:20,h:20,ax:10,ay:10,html:''},el=document.createElement('div');
 el.style.cssText='width:'+ic.w+'px;height:'+ic.h+'px;z-index:'+(this._o.zIndexOffset||0);el.innerHTML=ic.html;if(this._tip)el.title=this._tip;
 if(this._mk)this._mk.remove();this._mk=new ml.Marker({element:el,anchor:'top-left',offset:[-ic.ax,-ic.ay]}).setLngLat([this._ll.lng,this._ll.lat]).addTo(this._map._ml)};
Marker.prototype.setLatLng=function(p){this._ll=ll(p);if(this._mk)this._mk.setLngLat([this._ll.lng,this._ll.lat]);return this};
Marker.prototype.setIcon=function(ic){this._ic=ic;if(this._map)this._build();return this};
Marker.prototype.bindTooltip=function(t){this._tip=t;if(this._mk)this._mk.getElement().title=t;return this};
Marker.prototype.remove=function(){if(this._mk)this._mk.remove();this._mk=null};
function Geo(g,o){this._g=g;this._s=(o&&o.style)||{};this._id='geo'+(++uid)}
Geo.prototype.addTo=function(m){var s=this;this._map=m;m.whenReady(function(){if(!s._map)return;var x=m._ml;
 x.addSource(s._id,{type:'geojson',data:{type:'Feature',properties:{},geometry:s._g}});
 x.addLayer({id:s._id,type:'line',source:s._id,layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':s._s.color||'#2B6BFF','line-width':s._s.weight||4,'line-opacity':s._s.opacity==null?1:s._s.opacity}})});return this};
Geo.prototype.remove=function(){var m=this._map;this._map=null;if(m&&m._ml.getLayer(this._id)){m._ml.removeLayer(this._id);m._ml.removeSource(this._id)}};
Geo.prototype.getBounds=function(){var b=new ml.LngLatBounds();(this._g.coordinates||[]).forEach(function(c){b.extend(c)});return{_lb:b}};
function MapW(id){var M=this;M._q=[];M.ready=false;
 var m=M._ml=new ml.Map({container:id,style:{version:8,sources:{},layers:[]},center:[121.77,12.88],zoom:5,maxZoom:20,attributionControl:false,dragRotate:true,touchZoomRotate:true,pitchWithRotate:true});
 m.addControl(new ml.AttributionControl({compact:true}));m.addControl(new ml.NavigationControl({visualizePitch:true}),'top-left');
 m.on('load',function(){M.ready=true;M._q.splice(0).forEach(function(f){f()})})}
MapW.prototype.whenReady=function(f){this.ready?f():this._q.push(f)};
MapW.prototype.setView=function(c,z){c=ll(c);this._ml.jumpTo({center:[c.lng,c.lat],zoom:z});return this};
MapW.prototype.fitBounds=function(b,o){var lb;if(b&&b._lb)lb=b._lb;else{lb=new ml.LngLatBounds();b.forEach(function(p){var q=ll(p);lb.extend([q.lng,q.lat])})}
 var pd=o&&o.padding;pd=Array.isArray(pd)?pd[0]:(pd||0);this._ml.fitBounds(lb,{padding:pd,maxZoom:18,duration:500});return this};
MapW.prototype.removeLayer=function(x){if(x&&x.remove)x.remove();return this};
MapW.prototype.invalidateSize=function(){this._ml.resize();return this};
MapW.prototype.getContainer=function(){return this._ml.getCanvas()};
MapW.prototype.on=function(ev,fn){this._ml.on(ev,function(e){fn({latlng:{lat:e.lngLat.lat,lng:e.lngLat.lng}})});return this};
window.L={
 map:function(id){return new MapW(id)},
 marker:function(p,o){return new Marker(p,o)},
 divIcon:function(o){return{w:o.iconSize[0],h:o.iconSize[1],ax:o.iconAnchor[0],ay:o.iconAnchor[1],html:o.html}},
 circleMarker:function(p,o){o=o||{};var r=o.radius||6,w=o.weight||3,d=(r+w)*2,col=o.color||'#3388ff',fc=o.fillColor||col;
  return new Marker(p,{icon:{w:d,h:d,ax:d/2,ay:d/2,html:'<div style="width:'+d+'px;height:'+d+'px;box-sizing:border-box;border-radius:50%;border:'+w+'px solid '+col+';background:'+fc+';opacity:'+(o.fillOpacity==null?.2:o.fillOpacity)+'"></div>'}})},
 geoJSON:function(g,o){return new Geo(g,o)},
 featureGroup:function(a){return{getBounds:function(){var b=new ml.LngLatBounds();a.forEach(function(x){b.extend(x.getBounds()._lb)});return{_lb:b}}}}
};
})();
