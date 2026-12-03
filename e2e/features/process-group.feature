Feature: Process group

  @p0
  Scenario: A row I opened stays open when a new row streams in
    Why: I open the row to read along; it closing hides what I was reading.

    Given Pi thinks for a moment, then runs a two second command
    When I open the reasoning row while Pi is thinking
    And I open the bash row when it arrives
    Then the rows I opened are still open when the command finishes

  @p0
  Scenario: I can return to the group start during a long thought on my phone
    Given Pi is ready to stream a long thought on my phone
    When I open the thinking row and follow the streaming thought
    And I jump to the group start
    Then I can collapse the group while the thought continues
