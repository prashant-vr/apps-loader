export const AppLogo = ({ size = 'md', showText = true }) => {
  const dims = size === 'sm' ? 'w-7 h-7 rounded-lg' : size === 'lg' ? 'w-11 h-11 rounded-2xl' : 'w-9 h-9 rounded-xl';
  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <img
        src="/icons/icon-192.png"
        alt="Apps Loader"
        className={`${dims} object-cover shadow-sm ring-1 ring-black/10 shrink-0`}
        loading="eager"
      />
      {showText && (
        <span className="flex flex-col leading-none">
          <span className="font-extrabold tracking-tight text-base text-base-content">
            Apps<span className="text-primary">Loader</span>
          </span>
          <span className="text-[10px] font-medium uppercase tracking-widest text-base-content/50 mt-0.5">
            Hub &amp; Studio
          </span>
        </span>
      )}
    </span>
  );
};

export default AppLogo;
