Add-Type -AssemblyName System.Drawing

$root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$buildDir = Join-Path $root 'build'
New-Item -ItemType Directory -Path $buildDir -Force | Out-Null

function New-RoundedPath {
    param(
        [System.Drawing.RectangleF]$Rect,
        [single]$Radius
    )
    $path = [System.Drawing.Drawing2D.GraphicsPath]::new()
    $diameter = $Radius * 2
    $arc = [System.Drawing.RectangleF]::new($Rect.X, $Rect.Y, $diameter, $diameter)
    $path.AddArc($arc, 180, 90)
    $arc = [System.Drawing.RectangleF]::new($Rect.Right - $diameter, $Rect.Y, $diameter, $diameter)
    $path.AddArc($arc, 270, 90)
    $arc = [System.Drawing.RectangleF]::new($Rect.Right - $diameter, $Rect.Bottom - $diameter, $diameter, $diameter)
    $path.AddArc($arc, 0, 90)
    $arc = [System.Drawing.RectangleF]::new($Rect.X, $Rect.Bottom - $diameter, $diameter, $diameter)
    $path.AddArc($arc, 90, 90)
    $path.CloseFigure()
    return $path
}

function New-IconPng {
    param([int]$Size)

    $scale = [single]($Size / 512.0)
    $bitmap = [System.Drawing.Bitmap]::new($Size, $Size)
    $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
    $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $graphics.Clear([System.Drawing.Color]::Transparent)

    $bgRect = [System.Drawing.RectangleF]::new(16 * $scale, 16 * $scale, 480 * $scale, 480 * $scale)
    $bgPath = New-RoundedPath -Rect $bgRect -Radius ([single](112 * $scale))
    $bgBrush = [System.Drawing.Drawing2D.LinearGradientBrush]::new(
        $bgRect,
        [System.Drawing.Color]::FromArgb(255, 21, 25, 29),
        [System.Drawing.Color]::FromArgb(255, 9, 11, 14),
        [single]45
    )
    $graphics.FillPath($bgBrush, $bgPath)

    $glow = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb(30, 217, 255, 98))
    $graphics.FillEllipse($glow, 190 * $scale, 110 * $scale, 300 * $scale, 300 * $scale)

    # Back card (coral)
    $state = $graphics.Save()
    $graphics.TranslateTransform(256 * $scale, 256 * $scale)
    $graphics.RotateTransform(13)
    $graphics.TranslateTransform(-256 * $scale, -256 * $scale)
    $backRect = [System.Drawing.RectangleF]::new(186 * $scale, 132 * $scale, 172 * $scale, 238 * $scale)
    $backPath = New-RoundedPath -Rect $backRect -Radius ([single](25 * $scale))
    $backBrush = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb(255, 255, 107, 118))
    $graphics.FillPath($backBrush, $backPath)
    $graphics.Restore($state)

    # Front card (lime)
    $state = $graphics.Save()
    $graphics.TranslateTransform(256 * $scale, 256 * $scale)
    $graphics.RotateTransform(-8)
    $graphics.TranslateTransform(-256 * $scale, -256 * $scale)
    $frontRect = [System.Drawing.RectangleF]::new(142 * $scale, 134 * $scale, 184 * $scale, 248 * $scale)
    $frontPath = New-RoundedPath -Rect $frontRect -Radius ([single](27 * $scale))
    $frontBrush = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb(255, 217, 255, 98))
    $graphics.FillPath($frontBrush, $frontPath)

    $linePen = [System.Drawing.Pen]::new(
        [System.Drawing.Color]::FromArgb(110, 23, 28, 12),
        [single](8 * $scale)
    )
    $linePen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
    $linePen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
    $graphics.DrawLine($linePen, 178 * $scale, 214 * $scale, 290 * $scale, 214 * $scale)
    $graphics.DrawLine($linePen, 178 * $scale, 258 * $scale, 258 * $scale, 258 * $scale)
    $graphics.DrawLine($linePen, 178 * $scale, 302 * $scale, 232 * $scale, 302 * $scale)
    $graphics.Restore($state)

    $memory = [System.IO.MemoryStream]::new()
    $bitmap.Save($memory, [System.Drawing.Imaging.ImageFormat]::Png)
    $bytes = $memory.ToArray()
    $memory.Dispose()
    $graphics.Dispose()
    $bitmap.Dispose()
    $bgPath.Dispose()
    $bgBrush.Dispose()
    $backPath.Dispose()
    $backBrush.Dispose()
    $frontPath.Dispose()
    $frontBrush.Dispose()
    $linePen.Dispose()
    $glow.Dispose()

    return ,$bytes
}

$sizes = @(16, 24, 32, 48, 64, 128, 256)
$images = @{}
foreach ($size in $sizes) {
    $images[$size] = New-IconPng -Size $size
}

$iconPath = Join-Path $buildDir 'icon.ico'
$stream = [System.IO.File]::Create($iconPath)
$writer = [System.IO.BinaryWriter]::new($stream)

$writer.Write([UInt16]0)
$writer.Write([UInt16]1)
$writer.Write([UInt16]$sizes.Count)

$offset = 6 + (16 * $sizes.Count)
foreach ($size in $sizes) {
    $data = [byte[]]$images[$size]
    $dimension = if ($size -ge 256) { 0 } else { $size }
    $writer.Write([Byte]$dimension)
    $writer.Write([Byte]$dimension)
    $writer.Write([Byte]0)
    $writer.Write([Byte]0)
    $writer.Write([UInt16]1)
    $writer.Write([UInt16]32)
    $writer.Write([UInt32]$data.Length)
    $writer.Write([UInt32]$offset)
    $offset += $data.Length
}

foreach ($size in $sizes) {
    $data = [byte[]]$images[$size]
    $writer.Write($data)
}

$writer.Dispose()
$stream.Dispose()

$pngPath = Join-Path $buildDir 'icon.png'
[System.IO.File]::WriteAllBytes($pngPath, [byte[]]$images[256])

Write-Host "Wrote $iconPath and $pngPath"
