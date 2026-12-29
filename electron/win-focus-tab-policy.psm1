function ConvertTo-NormalizedMatchText {
    param([string]$Text = "")

    if ([string]::IsNullOrWhiteSpace($Text)) { return '' }

    # Strip zero-width characters
    $s = $Text -replace '[\u200B-\u200D\uFEFF]', ''

    # Fold Turkish I/i variants before invariant lowercasing so
    # "ERZURUM SOKAK LEZZETLERİ!" matches "Erzurum Sokak Lezzetleri!" and
    # dotted/dotless I compare consistently.
    $s = $s.Replace([char]0x0130, [char]'i')
    $s = $s.Replace([char]0x0131, [char]'i')
    $s = $s.Replace([char]'I', [char]'i')
    $s = $s.ToLowerInvariant()

    # Normalize Unicode dashes and smart quotes
    $s = $s -replace '[\u2010-\u2015\u2212]', '-'
    $s = $s -replace '[\u2018\u2019]', "'"
    $s = $s -replace '[\u201C\u201D]', '"'

    # Collapse whitespace
    $s = ($s -replace '\s+', ' ').Trim()
    return $s
}

function Get-MatchBaseSegment {
    param([string]$NormalizedText = "")

    if ([string]::IsNullOrWhiteSpace($NormalizedText)) { return '' }
    $parts = $NormalizedText -split '\s*[\(\[\|]\s*|\s+-\s+'
    if ($parts.Length -eq 0) { return '' }
    return $parts[0].Trim()
}

function Test-NormalizedPartMatch {
    param(
        [string]$Haystack = "",
        [string]$Needle = ""
    )

    if ([string]::IsNullOrWhiteSpace($Haystack) -or [string]::IsNullOrWhiteSpace($Needle)) {
        return $false
    }

    $h = ConvertTo-NormalizedMatchText $Haystack
    $n = ConvertTo-NormalizedMatchText $Needle
    if ($h.Length -eq 0 -or $n.Length -eq 0) { return $false }

    if ($n.Length -ge 3 -and $h.Contains($n)) { return $true }

    if ($n.Length -ge 12) {
        $prefix = $n.Substring(0, [Math]::Min(18, $n.Length)).Trim()
        if ($prefix.Length -ge 8 -and $h.Contains($prefix)) { return $true }
    }

    $base = Get-MatchBaseSegment $n
    if ($base.Length -ge 5 -and $h.Contains($base)) { return $true }

    return $false
}

function Get-TokenOverlapScore {
    param(
        [string]$Haystack = "",
        [string]$Needle = ""
    )

    if ([string]::IsNullOrWhiteSpace($Haystack) -or [string]::IsNullOrWhiteSpace($Needle)) {
        return 0
    }

    $h = ConvertTo-NormalizedMatchText $Haystack
    $n = ConvertTo-NormalizedMatchText $Needle
    if ($h.Length -eq 0 -or $n.Length -eq 0) { return 0 }

    $tokens = @($n -split '[^a-z0-9\u00C0-\u024F\u0400-\u04FF]+' | Where-Object { $_.Length -ge 3 } | Select-Object -Unique)
    if ($tokens.Count -eq 0) { return 0 }

    $hits = 0
    foreach ($tok in $tokens) {
        if ($h.Contains($tok)) {
            $hits++
        }
    }
    if ($hits -eq 0) { return 0 }
    if ($tokens.Count -eq 1) {
        return $(if ($tokens[0].Length -ge 4) { 40 } else { 0 })
    }
    return [int][Math]::Round((60.0 * $hits) / $tokens.Count)
}

function Test-IsCometBrowser {
    param(
        [string]$SourceApp = "",
        [string]$ProcessName = ""
    )

    if (-not [string]::IsNullOrWhiteSpace($SourceApp) -and ($SourceApp -match '(?i)comet')) {
        return $true
    }
    if (-not [string]::IsNullOrWhiteSpace($ProcessName) -and ($ProcessName -match '(?i)^comet(\.exe)?$')) {
        return $true
    }
    return $false
}

function Test-TabAudioPlayingHint {
    param([string]$TabName = "")

    if ([string]::IsNullOrWhiteSpace($TabName)) { return $false }
    $n = ConvertTo-NormalizedMatchText $TabName
    if ($n.Length -eq 0) { return $false }

    # Fold Turkish diacritics so "ses çalıyor" / "ses çalınıyor" match cleanly
    $n = $n.Replace([char]0x00E7, [char]'c') # ç
    $n = $n.Replace([char]0x011F, [char]'g') # ğ
    $n = $n.Replace([char]0x00F6, [char]'o') # ö
    $n = $n.Replace([char]0x015F, [char]'s') # ş
    $n = $n.Replace([char]0x00FC, [char]'u') # ü

    return ($n -match '(?:^|[\s\-\(\[])(?:audio playing|playing audio|ses caliyor|ses caliniyor|wiedergabe|lecture audio|reproduciendo audio)(?:$|[\s\-\)\]])')
}

function Select-BestTabCandidate {
    param(
        [object[]]$Tabs = @(),
        [string]$Title = "",
        [string]$Artist = "",
        [string]$SiteHint = "",
        [bool]$NotificationMode = $false,
        [bool]$IsPlaying = $false
    )

    if ($null -eq $Tabs -or $Tabs.Count -eq 0) { return $null }

    $normTitle = ConvertTo-NormalizedMatchText $Title
    $titleBase = Get-MatchBaseSegment $normTitle
    $normArtist = ConvertTo-NormalizedMatchText $Artist
    $normSiteHint = ConvertTo-NormalizedMatchText $SiteHint

    $best = $null
    $bestMethod = ''
    $bestScore = -1
    $bestIsMain = $false

    foreach ($tab in $Tabs) {
        if ($null -eq $tab) { continue }
        $name = [string]$tab.Name
        if ([string]::IsNullOrWhiteSpace($name)) { continue }
        $normName = ConvertTo-NormalizedMatchText $name
        if ($normName.Length -eq 0) { continue }

        $score = -1
        $method = ''

        $titleMatched = (-not [string]::IsNullOrWhiteSpace($Title)) -and (Test-NormalizedPartMatch $name $Title)
        $artistMatched = (-not [string]::IsNullOrWhiteSpace($Artist)) -and (Test-NormalizedPartMatch $name $Artist)

        if ($titleMatched) {
            $score = 100
            if ($artistMatched) { $score += 5 }
            $method = 'uia-tab'
        } elseif ($titleBase.Length -ge 3 -and $normArtist.Length -ge 3 -and $normName.Contains($titleBase) -and $normName.Contains($normArtist)) {
            $score = 90
            $method = 'uia-tab'
        } elseif ($NotificationMode) {
            if ($normSiteHint.Length -ge 2 -and $normName.Contains($normSiteHint)) {
                $score = 75
                $method = 'uia-tab-site-hint'
            } elseif ($artistMatched) {
                $score = 60
                $method = 'uia-tab-artist'
            } else {
                $titleOverlap = Get-TokenOverlapScore $name $Title
                $bodyOverlap = Get-TokenOverlapScore $name $Artist
                $bestOverlap = [Math]::Max($titleOverlap, $bodyOverlap)
                if ($bestOverlap -ge 35) {
                    $score = $bestOverlap
                    $method = 'uia-tab-tokens'
                }
            }
        } else {
            if ($artistMatched) {
                $score = 70
                $method = 'uia-tab-artist'
            } elseif (Test-TabAudioPlayingHint $name) {
                $score = if ($IsPlaying) { 65 } else { 55 }
                $method = 'uia-tab-audio'
            } elseif ($normName -match 'youtube music|spotify|soundcloud|apple music|deezer|tidal|bandcamp') {
                $score = 45
                $method = 'uia-tab-service'
            } elseif ($normName -match 'twitch|kick|youtube') {
                $score = 35
                $method = 'uia-tab-service'
            }
        }

        if ($score -lt 0) { continue }

        $isMain = [bool]$tab.IsMainTabStrip
        if ($null -eq $best -or $score -gt $bestScore -or ($score -eq $bestScore -and $isMain -and -not $bestIsMain)) {
            $best = $tab
            $bestMethod = $method
            $bestScore = $score
            $bestIsMain = $isMain
        }
    }

    if ($null -eq $best) { return $null }

    return @{
        Entry  = $best
        Method = $bestMethod
        Score  = $bestScore
    }
}

function Get-TabSwitchShortcut {
    param(
        [int]$IndexInContainer = -1,
        [int]$ContainerTabCount = 0,
        [bool]$IsMainTabStrip = $false
    )

    if (-not $IsMainTabStrip -or $IndexInContainer -lt 0 -or $ContainerTabCount -le 0) {
        return 0
    }
    if ($IndexInContainer -ge 0 -and $IndexInContainer -le 7) {
        return (0x31 + $IndexInContainer)
    }
    if ($ContainerTabCount -ge 9 -and $IndexInContainer -eq ($ContainerTabCount - 1)) {
        return 0x39
    }
    return 0
}

function Get-SafeTabClickPoints {
    param(
        [double]$Left,
        [double]$Top,
        [double]$Width,
        [double]$Height
    )

    if ($Width -lt 12 -or $Height -lt 12) { return @() }
    if ([double]::IsNaN($Left) -or [double]::IsNaN($Top) -or [double]::IsNaN($Width) -or [double]::IsNaN($Height)) { return @() }
    if ([double]::IsInfinity($Left) -or [double]::IsInfinity($Top) -or [double]::IsInfinity($Width) -or [double]::IsInfinity($Height)) { return @() }

    $cy = [int][Math]::Round($Top + ($Height * 0.50))

    if ($Width -ge 60) {
        $cx = [int][Math]::Round($Left + [Math]::Min([Math]::Max(34.0, $Width * 0.42), $Width - 28.0))
    } elseif ($Width -ge 28) {
        $cx = [int][Math]::Round($Left + ($Width * 0.40))
    } else {
        $cx = [int][Math]::Round($Left + ($Width * 0.50))
    }

    $points = [System.Collections.Generic.List[hashtable]]::new()
    $points.Add(@{ X = $cx; Y = $cy })

    if ($Width -ge 80) {
        $leftSafe = [int][Math]::Round($Left + 26.0)
        $rightSafe = [int][Math]::Round($Left + $Width - 30.0)
        if ($leftSafe -ne $cx) {
            $points.Add(@{ X = $leftSafe; Y = $cy })
        }
        if ($rightSafe -ne $cx -and $rightSafe -ne $leftSafe) {
            $points.Add(@{ X = $rightSafe; Y = $cy })
        }
    }

    return ,$points.ToArray()
}

Export-ModuleMember -Function *
