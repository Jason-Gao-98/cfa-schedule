param(
  [Parameter(Mandatory=$true)][string]$Src,      # 原图路径（jpg/png）
  [Parameter(Mandatory=$true)][string]$OutDir,   # 输出目录
  [Parameter(Mandatory=$true)][string]$Prefix,   # 文件名前缀（如 dec / bj）
  [int]$TileH = 760,                             # 每片源图高度
  [double]$Scale = 2.0,                          # 放大倍数（票价小字用2x）
  [int]$StartY = 0,
  [int]$EndY = 0                                 # 0=到图底
)
# 用法（PowerShell 5）：
#   & scripts\tools\crop.ps1 -Src C:\...\calendar.jpg -OutDir C:\...\tiles -Prefix dec
# 步进 = TileH*0.9（10% 重叠，防边界切断价格行）；输出 PNG 供 Read 工具逐张读取。
Add-Type -AssemblyName System.Drawing
$img = [System.Drawing.Image]::FromFile($Src)
$w = $img.Width; $h = $img.Height
if ($EndY -le 0 -or $EndY -gt $h) { $EndY = $h }
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$step = [int]($TileH * 0.9)
$i = 0; $y = $StartY
while ($y -lt $EndY) {
  $th = [Math]::Min($TileH, $EndY - $y)
  if ($th -lt 40) { break }
  $ow = [int]($w * $Scale); $oh = [int]($th * $Scale)
  $bmp = New-Object System.Drawing.Bitmap($ow, $oh)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $srcRect = New-Object System.Drawing.Rectangle(0, $y, $w, $th)
  $dstRect = New-Object System.Drawing.Rectangle(0, 0, $ow, $oh)
  $g.DrawImage($img, $dstRect, $srcRect, [System.Drawing.GraphicsUnit]::Pixel)
  $g.Dispose()
  $name = Join-Path $OutDir ("{0}_{1:d2}_y{2}.png" -f $Prefix, $i, $y)
  $bmp.Save($name, [System.Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
  Write-Output ("{0}  srcY={1} h={2} out={3}x{4}" -f (Split-Path $name -Leaf), $y, $th, $ow, $oh)
  $i++; $y = $y + $step
}
$img.Dispose()
