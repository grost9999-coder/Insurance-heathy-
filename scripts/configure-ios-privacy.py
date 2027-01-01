"""Apply purpose strings to the generated iOS target, preserving all other keys."""
import plistlib
from pathlib import Path
p=Path('ios/App/App/Info.plist')
with p.open('rb') as f:data=plistlib.load(f)
data['NSCameraUsageDescription']='拍攝保單文件以在手機上辨識文字，照片不會自動上傳。'
data['NSPhotoLibraryUsageDescription']='選取你指定的保單照片，以整理保單與保障內容。'
data['NSLocationWhenInUseUsageDescription']='經你同意後，僅使用此次定位填入縣市，供核對地區，不保存精確座標或住址。'
types=data.setdefault('CFBundleURLTypes',[])
if not any('com.hanben.policycheckup' in item.get('CFBundleURLSchemes',[]) for item in types):
    types.append({'CFBundleURLName':'policy-google-auth','CFBundleURLSchemes':['com.hanben.policycheckup']})
with p.open('wb') as f:plistlib.dump(data,f,sort_keys=False)
print('Configured camera and selected-photo purpose strings')
