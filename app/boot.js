setTimeout(function(){
 if(!document.body.classList.contains("ready")){
  var p=document.getElementById("boot")
  p.textContent="Could not start. Update Android System WebView or Edge WebView2 and check device storage."
  var b=document.createElement("button");b.textContent="Try again";b.onclick=function(){location.reload()};p.appendChild(b)
 }
},18000)
