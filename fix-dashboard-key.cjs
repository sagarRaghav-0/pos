const fs = require('node:fs');
const file = 'frontend/components/dashboard/SalesDashboard.tsx';
if (!fs.existsSync(file)) throw Error('Run from the pizza-cafe root folder.');
const src = fs.readFileSync(file, 'utf8');
const before = '<LoyaltySettings key={outletId}';
const after = '<LoyaltySettings key={"loyalty-"+outletId}';
if(src.includes(after) && !src.includes(before)) {
    console.log('Dashboard key already fixed.');
} else {
    if(src.split(before).length!==2 || src.includes(after)) throw Error('Unexpected dashboard version. No changes made.');
    const backup = '.dashboard-key-'+Date.now()+'.bak';
    fs.copyFileSync(file,backup,fs.constants.COPYFILE_EXCL);
    console.log('Original saved as '+backup);
    fs.writeFileSync(file,src.replace(before,after));
    console.log('Dashboard key fixed. Refresh the dashboard.');
}
