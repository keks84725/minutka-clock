Add-Type -AssemblyName System.Drawing
$dir = Join-Path $PSScriptRoot 'icons'
New-Item -ItemType Directory -Force $dir | Out-Null

foreach ($s in 192, 512) {
    $bmp = New-Object System.Drawing.Bitmap($s, $s)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = 'AntiAlias'
    $g.Clear([System.Drawing.Color]::FromArgb(18, 21, 31))

    $bg = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(28, 34, 51))
    $g.FillEllipse($bg, 0, 0, $s, $s)

    $gold = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(212, 169, 78))
    $cx = $s / 2
    $w = $s * 0.5
    $domeTop = $s * 0.24
    $domeH = $s * 0.46
    $y1 = $domeTop + $domeH / 2
    $y2 = $s * 0.70

    $g.FillPie($gold, [float]($cx - $w / 2), [float]$domeTop, [float]$w, [float]$domeH, 180, 180)
    $pts = @(
        (New-Object System.Drawing.PointF([float]($cx - $w / 2), [float]$y1)),
        (New-Object System.Drawing.PointF([float]($cx + $w / 2), [float]$y1)),
        (New-Object System.Drawing.PointF([float]($cx + $w * 0.62), [float]$y2)),
        (New-Object System.Drawing.PointF([float]($cx - $w * 0.62), [float]$y2))
    )
    $g.FillPolygon($gold, $pts)
    $g.FillRectangle($gold, [float]($cx - $w * 0.66), [float]$y2, [float]($w * 1.32), [float]($s * 0.05))
    $g.FillEllipse($gold, [float]($cx - $s * 0.05), [float]($y2 + $s * 0.07), [float]($s * 0.1), [float]($s * 0.1))
    $g.FillEllipse($gold, [float]($cx - $s * 0.04), [float]($domeTop - $s * 0.05), [float]($s * 0.08), [float]($s * 0.08))

    $g.Dispose()
    $bmp.Save((Join-Path $dir "icon-$s.png"), [System.Drawing.Imaging.ImageFormat]::Png)
    $bmp.Dispose()
    Write-Output "icon-$s.png done"
}