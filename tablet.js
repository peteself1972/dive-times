/* OnPanel tablet layout switch. Adds class "tab" to <html> on a big screen (and "wide" when it is held sideways);
   every tablet style in tablet.css hangs off those classes, so a phone never sees any of them.
   Uses the size of the screen itself, not the window height, so opening the keyboard can't flip the layout. */
(function(){
const root=document.documentElement;
function set(){const big=Math.min(screen.width,screen.height)>=600&&window.innerWidth>=760;
  root.classList.toggle('tab',big);root.classList.toggle('wide',big&&window.innerWidth>=1100)}
set();window.addEventListener('resize',set);
// the installed app is fixed upright for phones; let a tablet turn either way
if(root.classList.contains('tab'))try{const p=screen.orientation.lock('any');if(p&&p.catch)p.catch(()=>{})}catch(e){}
})();
